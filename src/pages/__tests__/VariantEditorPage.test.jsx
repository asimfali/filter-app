import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VariantEditorPage from '../VariantEditorPage';
import { catalogApi } from '../../api/catalog';
import { externalApi } from '../../api/external';
import { useAuth } from '../../contexts/AuthContext';

vi.mock('../../api/catalog', () => ({
  catalogApi: {
    productTypes: vi.fn(),
    variantFreeProducts: vi.fn(),
    variantParents: vi.fn(),
    variantFillExternalNames: vi.fn(),
    variantLink: vi.fn(),
    variantUnlink: vi.fn(),
    variantSetExternalName: vi.fn(),
  },
}));
vi.mock('../../api/external', () => ({ externalApi: { applyVariantRules: vi.fn() } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../components/common/SmartSelect', () => ({
  default: ({ placeholder, onSelect, onClear, value }) => (
    <div>
      <input placeholder={placeholder} readOnly value={value ? value.name : ''} />
      <button onClick={() => onSelect({ id: 500, name: 'Родитель X', product_type_id: 1 })}>select-parent</button>
      <button onClick={onClear}>clear-parent</button>
    </div>
  ),
}));

const ok = (data) => ({ ok: true, data });
const listOk = (items, total) => ok({ success: true, data: { items, total } });

const pt1 = { id: 1, name: 'Калорифер' };
const pt2 = { id: 2, name: 'Приточная установка' };

const parent1 = { id: 100, name: 'Родитель А', variants_count: 3 };
const parent2 = { id: 101, name: 'Родитель Б', variants_count: 0 };
const free1 = { id: 200, name: 'Изделие 1' };
const free2 = { id: 201, name: 'Изделие 2' };

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: { permissions: ['external.manage_variants'] } });
  catalogApi.productTypes.mockResolvedValue({ ok: true, data: [pt1, pt2] });
  catalogApi.variantParents.mockResolvedValue(listOk([], 0));
  catalogApi.variantFreeProducts.mockResolvedValue(listOk([], 0));
});

describe('VariantEditorPage — каркас/загрузка списков', () => {
  it('грузит типы продукции и рендерит их в глобальном селекторе', async () => {
    render(<VariantEditorPage onBack={vi.fn()} />);
    expect(await screen.findByText('Калорифер')).toBeInTheDocument();
    expect(screen.getByText('Приточная установка')).toBeInTheDocument();
  });

  it('loading/empty состояния для обеих колонок', async () => {
    let resolveParents;
    catalogApi.variantParents.mockReturnValue(new Promise(r => { resolveParents = r; }));
    render(<VariantEditorPage onBack={vi.fn()} />);
    expect(await screen.findByText('Загрузка...')).toBeInTheDocument();

    resolveParents(listOk([], 0));
    expect(await screen.findByText('Нет родителей')).toBeInTheDocument();
    expect(screen.getByText('Нет свободных изделий')).toBeInTheDocument();
  });

  it('рендерит строки родителей и свободных изделий с variants_count', async () => {
    catalogApi.variantParents.mockResolvedValue(listOk([parent1, parent2], 2));
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1, free2], 2));
    render(<VariantEditorPage onBack={vi.fn()} />);
    expect(await screen.findByText('Родитель А')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Родитель Б')).toBeInTheDocument();
    expect(screen.getByText('Изделие 1')).toBeInTheDocument();
    expect(screen.getByText('Изделие 2')).toBeInTheDocument();
  });

  it('"←" вызывает onBack', async () => {
    const onBack = vi.fn();
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={onBack} />);
    await screen.findByText('Редактор исполнений');
    await user.click(screen.getByText('←'));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('VariantEditorPage — поиск и пагинация', () => {
  it('поиск слева/справа вызывает variantParents/variantFreeProducts с q и сбрасывает страницу', async () => {
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Нет родителей');

    const searchInputs = screen.getAllByPlaceholderText('Поиск...');
    catalogApi.variantParents.mockClear();
    await user.type(searchInputs[0], 'ав');
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'ав', page: 1 })
    ));

    catalogApi.variantFreeProducts.mockClear();
    await user.type(searchInputs[1], 'из');
    await waitFor(() => expect(catalogApi.variantFreeProducts).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'из', page: 1 })
    ));
  });

  it('пагинация: не рендерится при totalPages<=1, кнопки листают страницы', async () => {
    catalogApi.variantParents.mockResolvedValue(listOk([parent1], 120));
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Родитель А');

    expect(screen.getByText('120 изделий')).toBeInTheDocument();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    // "←" неоднозначен: тот же символ у постоянной кнопки "Назад" в шапке
    const prevBtn = screen.getAllByText('←').find(b => b.disabled !== undefined && b.className.includes('px-2'));
    expect(prevBtn).toBeDisabled();

    const user = userEvent.setup();
    catalogApi.variantParents.mockClear();
    await user.click(screen.getByText('→'));
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2 })
    ));
  });

  it('свободные изделия: пагинация не рендерится при total<=50', async () => {
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1], 10));
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Изделие 1');
    expect(screen.queryByText('10 изделий')).not.toBeInTheDocument();
  });
});

describe('VariantEditorPage — глобальный фильтр типа продукции', () => {
  it('выбор типа продукции сбрасывает выбор и перезапрашивает обе колонки', async () => {
    catalogApi.variantParents.mockResolvedValue(listOk([parent1], 1));
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1], 1));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Родитель А');
    await user.click(screen.getByText('Изделие 1'));
    expect(await screen.findByText('1 выбрано')).toBeInTheDocument();

    catalogApi.variantParents.mockClear();
    catalogApi.variantFreeProducts.mockClear();
    await user.selectOptions(screen.getByDisplayValue('Все типы продукции'), '1');

    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ productTypeId: '1' })
    ));
    expect(catalogApi.variantFreeProducts).toHaveBeenCalledWith(
      expect.objectContaining({ productTypeId: '1' })
    );
    expect(screen.queryByText(/выбрано/)).not.toBeInTheDocument();
  });

  it('"Заполнить имена" показывается только при выбранном типе продукции', async () => {
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Редактор исполнений');
    expect(screen.queryByText('Заполнить имена')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.selectOptions(screen.getByDisplayValue('Все типы продукции'), '1');
    expect(await screen.findByText('Заполнить имена')).toBeInTheDocument();
  });
});

describe('VariantEditorPage — "Заполнить имена"', () => {
  const gotoWithType = async () => {
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Редактор исполнений');
    await user.selectOptions(screen.getByDisplayValue('Все типы продукции'), '1');
    await screen.findByText('Заполнить имена');
    return user;
  };

  it('отмена в модалке подтверждения — запрос не отправляется', async () => {
    const user = await gotoWithType();
    await user.click(screen.getByText('Заполнить имена'));
    await user.click(await screen.findByText('Отмена'));
    expect(catalogApi.variantFillExternalNames).not.toHaveBeenCalled();
  });

  it('успех — флеш с числом обновлённых, релоад родителей', async () => {
    catalogApi.variantFillExternalNames.mockResolvedValue(ok({ success: true, data: { updated: 4 } }));
    const user = await gotoWithType();
    catalogApi.variantParents.mockClear();
    await user.click(screen.getByText('Заполнить имена'));
    await user.click(await screen.findByText('Подтвердить'));

    expect(await screen.findByText('✓ Обновлено: 4')).toBeInTheDocument();
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalled());
  });

  it('ошибка — флеш с data.error', async () => {
    catalogApi.variantFillExternalNames.mockResolvedValue({ ok: true, data: { success: false, error: 'Нет прав' } });
    const user = await gotoWithType();
    await user.click(screen.getByText('Заполнить имена'));
    await user.click(await screen.findByText('Подтвердить'));
    expect(await screen.findByText('Нет прав')).toBeInTheDocument();
  });
});

describe('VariantEditorPage — фильтры и выбор свободных изделий', () => {
  it('чекбоксы "Проблемные"/"С исполнениями" вызывают changeExtra на родителях', async () => {
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Нет родителей');

    catalogApi.variantParents.mockClear();
    await user.click(screen.getByText('Проблемные'));
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ problematic: true })
    ));

    catalogApi.variantParents.mockClear();
    await user.click(screen.getByText('С исполнениями'));
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ withVariants: true })
    ));
  });

  it('чекбокс строки выбирает изделие, бейдж "N выбрано" появляется', async () => {
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1, free2], 2));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Изделие 1');

    const checkboxes = document.querySelectorAll('input[type="checkbox"]');
    const rowCheckbox = Array.from(checkboxes).find(cb => cb.closest('div')?.textContent?.includes('Изделие 1'));
    await user.click(rowCheckbox);
    expect(await screen.findByText('1 выбрано')).toBeInTheDocument();
  });

  it('"Выбрать все на странице" выбирает и снимает выбор со всех', async () => {
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1, free2], 2));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Изделие 1');

    await user.click(screen.getByText('Выбрать все на странице'));
    expect(await screen.findByText('2 выбрано')).toBeInTheDocument();

    await user.click(screen.getByText('Выбрать все на странице'));
    expect(screen.queryByText(/выбрано/)).not.toBeInTheDocument();
  });
});

// ── Модуль 19 / шаг 2: привязка/отвязка, external name, выбор родителя ────

const variant1 = { id: 300, name: 'Исполнение 1' };
const variant2 = { id: 301, name: 'Исполнение 2' };

// variantParents обслуживает и постраничный список, и запрос вариантов конкретного родителя
// (по наличию parentId в аргументах) — роутим единым моком.
const routeVariantParents = (overrides = {}) => (opts) => {
  if (opts?.parentId) {
    return Promise.resolve(ok({ success: true, data: { variants: overrides.variants ?? [] } }));
  }
  return Promise.resolve(listOk(overrides.parentsItems ?? [], overrides.parentsTotal ?? 0));
};

describe('VariantEditorPage — выбор родителя', () => {
  it('клик по строке родителя грузит его исполнения и подставляет external_name', async () => {
    const parentWithName = { ...parent1, external_name: 'Внешнее имя' };
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parentWithName], parentsTotal: 1, variants: [variant1, variant2],
    }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));

    expect(await screen.findByText('Исполнения (2)')).toBeInTheDocument();
    expect(screen.getByText('Исполнение 1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Внешнее имя')).toBeInTheDocument();
  });

  it('выбор родителя подставляет фильтр свободных изделий по контексту родителя', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1,
    }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    catalogApi.variantFreeProducts.mockClear();
    await user.click(await screen.findByText('Родитель А'));

    await waitFor(() => expect(catalogApi.variantFreeProducts).toHaveBeenCalledWith(
      expect.objectContaining({ parentName: 'Родитель А', parentId: 100 })
    ));
  });

  it('SmartSelect (onSelect) тоже выбирает родителя', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({ variants: [] }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Нет родителей');
    await user.click(screen.getByText('select-parent'));
    await waitFor(() => expect(catalogApi.variantParents).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: 500 })
    ));
  });

  it('"clear-parent" (onClear) сбрасывает выбранного родителя и исполнения', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [variant1],
    }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    await screen.findByText('Исполнения (1)');

    await user.click(screen.getByText('clear-parent'));
    expect(screen.queryByText('Исполнения (1)')).not.toBeInTheDocument();
    expect(screen.queryByText('Название для внешнего сайта')).not.toBeInTheDocument();
  });
});

describe('VariantEditorPage — привязка (handleLink)', () => {
  const gotoWithParentAndSelection = async (overrides = {}) => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: overrides.variants ?? [],
    }));
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1, free2], 2));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    await screen.findByText('Изделие 1');
    await user.click(screen.getByText('Изделие 1'));
    return user;
  };

  it('кнопка меняет текст/disabled по состоянию выбора', async () => {
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free1], 1));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Изделие 1');
    expect(screen.getByText('Выберите изделия слева')).toBeDisabled();

    await user.click(screen.getByText('Изделие 1'));
    expect(screen.getByText('Привязать (1) → родитель')).toBeDisabled();

    catalogApi.variantParents.mockImplementation(routeVariantParents({ parentsItems: [parent1], parentsTotal: 1 }));
    await user.click(screen.getByText('select-parent'));
    expect(await screen.findByText('Привязать (1) → родитель')).toBeEnabled();
  });

  it('успех: флеш с числом, сброс выбора, релоад free+исполнений', async () => {
    const user = await gotoWithParentAndSelection();
    catalogApi.variantLink.mockResolvedValue(ok({ success: true, data: { linked: 1 } }));
    catalogApi.variantFreeProducts.mockClear();
    catalogApi.variantFreeProducts.mockResolvedValueOnce(listOk([free2], 1));
    // повторный вызов variantFreeProducts внутри handleLink проверяет остаток свободных для родителя
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([free2], 1));

    await user.click(screen.getByText('Привязать (1) → родитель'));

    expect(await screen.findByText('✓ Привязано: 1')).toBeInTheDocument();
    expect(catalogApi.variantLink).toHaveBeenCalledWith([200], 100, null);
    expect(screen.queryByText(/выбрано/)).not.toBeInTheDocument();
  });

  it('после привязки, если у родителя не осталось свободных — родитель убирается из списка и контекст сбрасывается', async () => {
    const user = await gotoWithParentAndSelection();
    catalogApi.variantLink.mockResolvedValue(ok({ success: true, data: { linked: 1 } }));
    catalogApi.variantFreeProducts.mockResolvedValue(listOk([], 0));

    await user.click(screen.getByText('Привязать (1) → родитель'));

    await waitFor(() => expect(screen.queryByText('Родитель А')).not.toBeInTheDocument());
    expect(screen.queryByText('Название для внешнего сайта')).not.toBeInTheDocument();
  });

  it('ошибка привязки показывает data.error', async () => {
    const user = await gotoWithParentAndSelection();
    catalogApi.variantLink.mockResolvedValue({ ok: true, data: { success: false, error: 'Уже привязано' } });
    await user.click(screen.getByText('Привязать (1) → родитель'));
    expect(await screen.findByText('Уже привязано')).toBeInTheDocument();
  });
});

describe('VariantEditorPage — исполнения и отвязка', () => {
  it('пустой список исполнений показывает подсказку', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [],
    }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    expect(await screen.findByText('Нет исполнений')).toBeInTheDocument();
  });

  it('"✕ Отвязать" вызывает variantUnlink и обновляет всё', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [variant1],
    }));
    catalogApi.variantUnlink.mockResolvedValue(ok({ success: true }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    await screen.findByText('Исполнение 1');

    await user.click(screen.getByTitle('Отвязать'));
    expect(await screen.findByText('✓ Отвязано')).toBeInTheDocument();
    expect(catalogApi.variantUnlink).toHaveBeenCalledWith([300]);
  });

  it('ошибка отвязки показывает data.error', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [variant1],
    }));
    catalogApi.variantUnlink.mockResolvedValue({ ok: true, data: { success: false, error: 'Нельзя отвязать' } });
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    await screen.findByText('Исполнение 1');
    await user.click(screen.getByTitle('Отвязать'));
    expect(await screen.findByText('Нельзя отвязать')).toBeInTheDocument();
  });
});

describe('VariantEditorPage — сохранение external name', () => {
  it('успешное сохранение показывает флеш', async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [],
    }));
    catalogApi.variantSetExternalName.mockResolvedValue({ ok: true, data: { success: true } });
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await user.click(await screen.findByText('Родитель А'));
    await screen.findByText('Название для внешнего сайта');

    await user.type(screen.getByPlaceholderText('Родитель А'), 'Новое имя');
    await user.click(screen.getByText('Сохранить'));

    await waitFor(() => expect(catalogApi.variantSetExternalName).toHaveBeenCalledWith(100, 'Новое имя'));
    expect(await screen.findByText('✓ Название сохранено')).toBeInTheDocument();
  });
});

describe('VariantEditorPage — автоподбор', () => {
  const setup = async () => {
    catalogApi.variantParents.mockImplementation(routeVariantParents({
      parentsItems: [parent1], parentsTotal: 1, variants: [],
    }));
    const user = userEvent.setup();
    render(<VariantEditorPage onBack={vi.fn()} />);
    await screen.findByText('Родитель А');
    await user.selectOptions(screen.getByRole('combobox'), '1');
    return user;
  };

  it('без права кнопка не показывается', async () => {
    useAuth.mockReturnValue({ user: { permissions: [] } });
    await setup();
    expect(screen.queryByText('Автоподбор')).not.toBeInTheDocument();
  });

  it('предпросмотр → применить', async () => {
    externalApi.applyVariantRules
      .mockResolvedValueOnce(ok({ success: true, data: { total: 5, linked: 2, errors: [], pairs: [{ id: 1, name: 'ВЦ14-1', parent_id: 9, parent_name: 'ВЦ 14' }] } }))
      .mockResolvedValueOnce(ok({ success: true, data: { total: 5, linked: 2, errors: [] } }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Будет привязано 2 исполнений (из 5)')).toBeInTheDocument();
    expect(externalApi.applyVariantRules).toHaveBeenCalledWith(1, false, { dry_run: true, only_free: true });
    await user.click(screen.getByText('Применить'));
    expect(await screen.findByText('✓ Привязано: 2')).toBeInTheDocument();
    expect(externalApi.applyVariantRules).toHaveBeenLastCalledWith(1, false, { dry_run: false, only_free: true });
  });

  it('linked == 0 — сообщение без модалки', async () => {
    externalApi.applyVariantRules.mockResolvedValue(ok({ success: true, data: { total: 5, linked: 0, errors: [], pairs: [] } }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Подходящих правил/совпадений нет')).toBeInTheDocument();
    expect(screen.queryByText('Применить')).not.toBeInTheDocument();
  });

  it('предпросмотр по осям: логика, базовые оси и пропущенные', async () => {
    externalApi.applyVariantRules
      .mockResolvedValueOnce(ok({
        success: true,
        data: {
          strategy: 'axes',
          base_axes: [
            { id: 1, code: 'TYPE', name: 'Серия' },
            { id: 2, code: 'diam_RK', name: 'Диаметр РК' },
            { id: 3, code: 'DD', name: 'Коэффициент диаметра' },
          ],
          total: 10,
          linked: 3,
          skipped: 7,
          skipped_missing_axis: 2,
          errors: [],
          pairs: [{ id: 1, name: 'ВЦ4-70-2,5ЛЕВ', parent_id: 9, parent_name: 'ВЦ4-70-2,5' }],
        },
      }))
      .mockResolvedValueOnce(ok({ success: true, data: { strategy: 'axes', linked: 3, errors: [] } }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Логика: по осям — Серия, Диаметр РК, Коэффициент диаметра')).toBeInTheDocument();
    expect(screen.getByText('Пропущено без значений базовых осей: 2')).toBeInTheDocument();
    await user.click(screen.getByText('Применить'));
    expect(await screen.findByText('✓ Привязано: 3 (по осям)')).toBeInTheDocument();
  });

  it('предпросмотр по правилам: regex без списка осей', async () => {
    externalApi.applyVariantRules
      .mockResolvedValueOnce(ok({
        success: true,
        data: {
          strategy: 'regex',
          total: 5,
          linked: 2,
          errors: [],
          pairs: [{ id: 1, name: 'ВЦ14-1', parent_id: 9, parent_name: 'ВЦ 14' }],
        },
      }))
      .mockResolvedValueOnce(ok({ success: true, data: { strategy: 'regex', linked: 2, errors: [] } }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Логика: по правилам')).toBeInTheDocument();
    await user.click(screen.getByText('Применить'));
    expect(await screen.findByText('✓ Привязано: 2 (по правилам)')).toBeInTheDocument();
  });

  it('strategy none — подсказка вместо модалки', async () => {
    externalApi.applyVariantRules.mockResolvedValue(ok({
      success: true,
      data: { strategy: 'none', total: 5, linked: 0, errors: [], skipped_missing_axis: 5 },
    }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Не настроены ни базовые оси, ни правила')).toBeInTheDocument();
    expect(screen.queryByText('Применить')).not.toBeInTheDocument();
  });

  it('старый ответ без strategy не ломает превью и флеш', async () => {
    externalApi.applyVariantRules
      .mockResolvedValueOnce(ok({
        success: true,
        data: { total: 5, linked: 2, errors: [], pairs: [{ id: 1, name: 'ВЦ14-1', parent_id: 9, parent_name: 'ВЦ 14' }] },
      }))
      .mockResolvedValueOnce(ok({ success: true, data: { total: 5, linked: 2, errors: [] } }));
    const user = await setup();
    await user.click(screen.getByText('Автоподбор'));
    expect(await screen.findByText('Будет привязано 2 исполнений (из 5)')).toBeInTheDocument();
    expect(screen.queryByText(/^Логика:/)).not.toBeInTheDocument();
    await user.click(screen.getByText('Применить'));
    expect(await screen.findByText('✓ Привязано: 2')).toBeInTheDocument();
  });
});
