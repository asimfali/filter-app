import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SpecSetsModal from '../SpecSetsModal';
import { catalogApi } from '../../../api/catalog';

vi.mock('../../../api/catalog', () => ({
  catalogApi: {
    specSets: vi.fn(),
    specDefinitions: vi.fn(),
    parameterAxes: vi.fn(),
    parameterValues: vi.fn(),
    specSetCreate: vi.fn(),
    specSetUpdate: vi.fn(),
    specSetRemove: vi.fn(),
  },
}));

const axes = [
  { id: 12, name: 'Тип оборудования', code: 'automatics' },
  { id: 5, name: 'Серия', code: 'series' },
];

const definitions = [
  { id: 101, name: 'Ширина', display_name: 'Ширина, мм', group: { id: 1, name: 'Габариты', sort_order: 1 } },
  { id: 102, name: 'Цена', display_name: 'Цена руб.', group: { id: 2, name: 'Экономика', sort_order: 2 } },
];

const conditionValues = {
  12: [{ id: 45, value: 'Гибкие вставки ВГ' }, { id: 46, value: 'Другое' }],
  5: [{ id: 70, value: 'ВЦ 4-70' }],
};

const set1 = {
  id: 7,
  product_type: 3,
  name: 'Гибкие вставки',
  slug: 'gibkie_vstavki',
  is_active: true,
  is_default: false,
  sort_order: 0,
  conditions: [{
    axis: 12, axis_name: 'Тип оборудования', axis_code: 'automatics',
    values: [{ id: 45, value: 'Гибкие вставки ВГ' }],
  }],
  items: [{ definition: 101, sort_order: 0 }],
};

const ok = (data) => ({ ok: true, status: 200, data });

const setup = async (overrides = {}) => {
  catalogApi.specSets.mockResolvedValue(ok([set1]));
  catalogApi.specDefinitions.mockResolvedValue(ok(definitions));
  catalogApi.parameterAxes.mockResolvedValue(ok(axes));
  catalogApi.parameterValues.mockImplementation(axisId => Promise.resolve(
    ok(conditionValues[String(axisId)] || [])
  ));
  const onClose = vi.fn();
  render(<SpecSetsModal productTypeId={3} onClose={onClose} {...overrides} />);
  await screen.findByText('Гибкие вставки');
  return { onClose };
};

beforeEach(() => vi.clearAllMocks());

describe('SpecSetsModal — загрузка и просмотр', () => {
  it('загружает наборы, показывает список, условие и состав по группам', async () => {
    await setup();
    expect(catalogApi.specSets).toHaveBeenCalledWith(3);
    expect(catalogApi.specDefinitions).toHaveBeenCalledWith(3);
    expect(catalogApi.parameterAxes).toHaveBeenCalledWith(3, true);

    // условие первого набора и его значения загружены чипами
    expect(await screen.findByText('Тип оборудования = Гибкие вставки ВГ')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Гибкие вставки ВГ' })).toBeInTheDocument();
    // определения сгруппированы, выбранное отмечено
    expect(screen.getByText('Габариты')).toBeInTheDocument();
    expect(screen.getByText('Экономика')).toBeInTheDocument();
    const checkbox = screen.getByRole('checkbox', { name: 'Ширина, мм' });
    expect(checkbox).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Цена руб.' })).not.toBeChecked();
  });

  it('поиск по характеристикам фильтрует список определений', async () => {
    const user = userEvent.setup();
    await setup();
    await screen.findByText('Габариты');
    await user.type(screen.getByLabelText('Поиск характеристик'), 'цен');
    expect(screen.queryByText('Ширина, мм')).not.toBeInTheDocument();
    expect(screen.getByText('Цена руб.')).toBeInTheDocument();
  });
});

describe('SpecSetsModal — создание и сохранение', () => {
  it('новый набор: авто-slug, условие по оси, состав и payload в specSetCreate', async () => {
    catalogApi.specSetCreate.mockResolvedValue({
      ok: true, status: 201,
      data: { id: 8, product_type: 3, name: 'Гибкие вставки', slug: 'gibkie_vstavki', is_active: true, is_default: false, sort_order: 0, conditions: [], items: [] },
    });
    const user = userEvent.setup();
    await setup();

    await user.click(screen.getByTitle('Новый набор'));
    await user.type(screen.getByPlaceholderText('Например: Гибкие вставки ВГ'), 'Гибкие вставки');
    expect(screen.getByPlaceholderText('gibkie_vstavki_vg')).toHaveValue('gibkie_vstavki');

    await user.click(screen.getByText('+ Добавить условие'));
    await user.selectOptions(screen.getByLabelText('Ось условия 1'), '5');
    await user.click(await screen.findByRole('button', { name: 'ВЦ 4-70' }));
    await user.click(screen.getByText('Ширина, мм'));

    await user.click(screen.getByText('Сохранить'));
    await waitFor(() => expect(catalogApi.specSetCreate).toHaveBeenCalledWith({
      product_type: 3,
      name: 'Гибкие вставки',
      slug: 'gibkie_vstavki',
      is_active: true,
      is_default: false,
      sort_order: 0,
      conditions: [{ axis: 5, values: [70] }],
      items: [{ definition: 101, sort_order: 0 }],
    }));
  });

  it('валидация: без названия и без значений условие не отправляются', async () => {
    const user = userEvent.setup();
    await setup();
    await user.click(screen.getByTitle('Новый набор'));
    await user.click(screen.getByText('Сохранить'));
    expect(await screen.findByText('Укажите название набора')).toBeInTheDocument();
    expect(catalogApi.specSetCreate).not.toHaveBeenCalled();
  });

  it('редактирование существующего набора уходит в specSetUpdate с id', async () => {
    catalogApi.specSetUpdate.mockResolvedValue(ok({ ...set1, name: 'Новое имя' }));
    const user = userEvent.setup();
    await setup();

    const nameInput = screen.getByPlaceholderText('Например: Гибкие вставки ВГ');
    await user.clear(nameInput);
    await user.type(nameInput, 'Новое имя');
    await user.click(screen.getByText('Сохранить'));
    await waitFor(() => expect(catalogApi.specSetUpdate).toHaveBeenCalledWith(
      7, expect.objectContaining({ name: 'Новое имя', product_type: 3 })
    ));
  });

  it('ошибка бэка (DRF 400) показывается текстом', async () => {
    catalogApi.specSetUpdate.mockResolvedValue({
      ok: false, status: 400, data: { slug: ['Набор с таким slug уже существует.'] },
    });
    const user = userEvent.setup();
    await setup();
    await user.click(screen.getByText('Сохранить'));
    expect(await screen.findByText('Набор с таким slug уже существует.')).toBeInTheDocument();
  });
});

describe('SpecSetsModal — удаление и закрытие', () => {
  it('удаление после подтверждения вызывает specSetRemove и оставляет форму нового набора', async () => {
    catalogApi.specSetRemove.mockResolvedValue({ ok: true, status: 204, data: null });
    const user = userEvent.setup();
    await setup();

    await user.click(screen.getByText('Удалить'));
    await user.click(await screen.findByText('Подтвердить'));
    await waitFor(() => expect(catalogApi.specSetRemove).toHaveBeenCalledWith(7));
    expect(screen.getByText('Наборов пока нет')).toBeInTheDocument();
  });

  it('закрытие с несохранёнными правками спрашивает подтверждение и передаёт changed=false', async () => {
    const user = userEvent.setup();
    const { onClose } = await setup();

    await user.type(screen.getByPlaceholderText('Например: Гибкие вставки ВГ'), '!');
    await user.click(screen.getByText('Отмена'));
    await user.click(await screen.findByText('Подтвердить'));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it('после сохранения закрытие передаёт changed=true без вопроса', async () => {
    catalogApi.specSetUpdate.mockResolvedValue(ok(set1));
    const user = userEvent.setup();
    const { onClose } = await setup();

    await user.type(screen.getByPlaceholderText('Например: Гибкие вставки ВГ'), '!');
    await user.click(screen.getByText('Сохранить'));
    await waitFor(() => expect(catalogApi.specSetUpdate).toHaveBeenCalled());
    await user.click(screen.getByText('Отмена'));
    expect(onClose).toHaveBeenCalledWith(true);
  });
});
