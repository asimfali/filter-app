import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SyncModal from '../SyncModal';
import { externalApi } from '../../../api/external';
import { catalogApi } from '../../../api/catalog';
import { selectionApi } from '../../../api/selection';
import { mediaApi } from '../../../api/media';
import { dealersApi } from '../../../api/dealers';

vi.mock('../../../api/external', () => ({
  externalApi: {
    getSyncConfigs: vi.fn(),
    syncPrices: vi.fn(),
    syncCatalog: vi.fn(),
    getVariantRules: vi.fn(),
    applyVariantRules: vi.fn(),
    getRsyncFolders: vi.fn(),
    rsyncMedia: vi.fn(),
    pushFanCharts: vi.fn(),
    pushToSite: vi.fn(),
    taskStatus: vi.fn(),
    missingProducts: vi.fn(),
  },
}));
vi.mock('../../../api/catalog', () => ({
  catalogApi: { productTypes: vi.fn(), chainSummary: vi.fn() },
}));
vi.mock('../../../api/media', () => ({
  mediaApi: { syncMediaToS3: vi.fn(), getFormData: vi.fn() },
}));
vi.mock('../../../api/selection', () => ({
  selectionApi: {
    extractUpload: vi.fn(),
    extractApply: vi.fn(),
    extractStatus: vi.fn(),
    extractConfigs: vi.fn(),
    dxfImportUpload: vi.fn(),
    dxfImportStatus: vi.fn(),
    dxfCheckExists: vi.fn(),
  },
}));
vi.mock('../../../api/dealers', () => ({ dealersApi: { pushToSite: vi.fn() } }));

const userWith = (...perms) => ({ id: 1, permissions: perms });
const respOk = (data) => ({ ok: true, data });

// микрозадачи для .then()-цепочек, не завязанные на fake/real timers
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  // страховка от протечки fake timers между тестами (см. коммит ProfileModal)
  vi.useRealTimers();
});

describe('SyncModal — гейт по правам', () => {
  it('без нужного права рендерит null', () => {
    // Хуки (включая useEffect с config.loadItems()) выполняются независимо от
    // permission-гейта — он лишь обрывает JSX-рендер — поэтому loadItems всё
    // равно должен резолвиться, иначе .then() на undefined роняет компонент
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [] }));
    const { container } = render(<SyncModal user={userWith()} mode="prices" onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SyncModal — generic async (mode="prices")', () => {
  const user1 = userWith('external.sync_prices');

  it('показывает "Загрузка...", пока список не пришёл', () => {
    externalApi.getSyncConfigs.mockReturnValue(new Promise(() => {}));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    expect(screen.getByText('Загрузка...')).toBeInTheDocument();
  });

  it('рендерит элементы, полученные из loadItems', async () => {
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'Конфиг А' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    expect(await screen.findByText('Конфиг А')).toBeInTheDocument();
  });

  it('"Запустить все" задизейблен при пустом списке', () => {
    externalApi.getSyncConfigs.mockReturnValue(new Promise(() => {}));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    expect(screen.getByText('Запустить все')).toBeDisabled();
  });

  it('запуск: async-успех → поллинг taskStatus каждые 2с → formatResult при ready', async () => {
    vi.useFakeTimers();
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'Конфиг А' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();

    externalApi.syncPrices.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(
      respOk({ success: true, data: { ready: true, result: { success: true, created: 3, updated: 5 } } })
    );

    await act(async () => {
      fireEvent.click(screen.getByText('Запустить'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(externalApi.syncPrices).toHaveBeenCalledWith(1);
    expect(screen.getByText('Выполняется...')).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(externalApi.taskStatus).toHaveBeenCalledWith('t1');
    expect(screen.getByText('✓ Создано: 3, обновлено: 5')).toHaveClass('text-emerald-500');
  });

  it('formatResult дописывает ", ошибок: N", если result.errors задан', async () => {
    vi.useFakeTimers();
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();
    externalApi.syncPrices.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(
      respOk({ success: true, data: { ready: true, result: { success: true, created: 1, updated: 0, errors: 2 } } })
    );

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(screen.getByText('✓ Создано: 1, обновлено: 0, ошибок: 2')).toBeInTheDocument();
  });

  it('formatResult показывает ✗, если сама задача завершилась неуспехом', async () => {
    vi.useFakeTimers();
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();
    externalApi.syncPrices.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(
      respOk({ success: true, data: { ready: true, result: { success: false, error: 'Нет соединения с 1С' } } })
    );

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(screen.getByText('✗ Нет соединения с 1С')).toHaveClass('text-red-500');
  });

  it('продолжает опрашивать, если задача ещё не готова', async () => {
    vi.useFakeTimers();
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();
    externalApi.syncPrices.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(respOk({ success: true, data: { ready: false } }));

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(externalApi.taskStatus).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(externalApi.taskStatus).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Выполняется...')).toBeInTheDocument();
  });

  it('неудачный запуск (ok:false) сразу показывает "Ошибка", без поллинга', async () => {
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();
    externalApi.syncPrices.mockResolvedValue({ ok: false, data: {} });

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByText('Ошибка')).toBeInTheDocument();
    expect(externalApi.taskStatus).not.toHaveBeenCalled();
  });

  it('неудачный запуск использует data.error.message, если он есть', async () => {
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();
    externalApi.syncPrices.mockResolvedValue({ ok: true, data: { success: false, error: { message: 'Конфиг недоступен' } } });

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByText('Конфиг недоступен')).toBeInTheDocument();
  });

  it('runAll запускает элементы последовательно и блокирует футер на время выполнения', async () => {
    externalApi.getSyncConfigs.mockResolvedValue(
      respOk({ success: true, data: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] })
    );
    render(<SyncModal user={user1} mode="prices" onClose={vi.fn()} />);
    await flush();

    let resolveFirst;
    externalApi.syncPrices.mockImplementation((id) => {
      if (id === 1) return new Promise((r) => { resolveFirst = r; });
      return Promise.resolve(respOk({ success: true, data: { task_id: 't2' } }));
    });

    fireEvent.click(screen.getByText('Запустить все'));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByText('Запуск всех...')).toBeDisabled();
    expect(externalApi.syncPrices).toHaveBeenCalledTimes(1); // второй ждёт первого

    await act(async () => {
      resolveFirst(respOk({ success: true, data: { task_id: 't1' } }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(externalApi.syncPrices).toHaveBeenCalledTimes(2);
  });
});

describe('SyncModal — rsync "Запустить все"', () => {
  const setup = async () => {
    externalApi.getRsyncFolders.mockResolvedValue(respOk({ success: true, data: [{ id: 'all', name: 'Все файлы' }, { id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }));
    externalApi.rsyncMedia.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    render(<SyncModal user={userWith('external.rsync_media')} mode="rsync" onClose={vi.fn()} />);
    await flush();
  };

  it('в списке нет «Все файлы», только папки', async () => {
    await setup();
    expect(screen.queryByText('Все файлы')).not.toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('один прогон rsyncMedia("all", true), без отдельных папок', async () => {
    await setup();
    await act(async () => {
      fireEvent.click(screen.getByText('Запустить все'));
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(externalApi.rsyncMedia.mock.calls).toEqual([['all', true]]);
  });

  it('запуск одной папки отправляет документы: rsyncMedia(id, true)', async () => {
    await setup();
    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]);
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(externalApi.rsyncMedia.mock.calls).toEqual([['a', true]]);
  });

  it('formatResult показывает пропущенные папки', async () => {
    vi.useFakeTimers();
    await setup();
    externalApi.taskStatus.mockResolvedValue(respOk({
      success: true,
      data: { ready: true, result: { success: true, folders: [], skipped: ['a', 'b'] } },
    }));
    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]);
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByText('✓ Синхронизировано папок: 0, пропущено: 2 (нет каталога)')).toBeInTheDocument();
  });
});

describe('SyncModal — закрытие', () => {
  const user1 = userWith('external.sync_prices');

  beforeEach(() => {
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: [] }));
  });

  it('✕ в шапке вызывает onClose', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SyncModal user={user1} mode="prices" onClose={onClose} />);
    await user.click(screen.getByText('✕'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('кнопка "Закрыть" в футере вызывает onClose', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SyncModal user={user1} mode="prices" onClose={onClose} />);
    await user.click(screen.getByText('Закрыть'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('клик по фону вызывает onClose, клик по панели — нет', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(<SyncModal user={user1} mode="prices" onClose={onClose} />);
    await user.click(screen.getByText('Обновить цены'));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(container.firstChild);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape закрывает', () => {
    const onClose = vi.fn();
    render(<SyncModal user={user1} mode="prices" onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('SyncModal — non-async с extraControls (mode="variants")', () => {
  const user1 = userWith('external.manage_variants');

  it('чекбокс resetFirst включён по умолчанию; успех приходит сразу, без поллинга', async () => {
    externalApi.getVariantRules.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'Правило А' }] }));
    render(<SyncModal user={user1} mode="variants" onClose={vi.fn()} />);
    await screen.findByText('Правило А');
    expect(screen.getByRole('checkbox')).toBeChecked();

    externalApi.applyVariantRules.mockResolvedValue(respOk({ success: true, data: { linked: 5, skipped: 1 } }));
    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });

    expect(externalApi.applyVariantRules).toHaveBeenCalledWith(1, true);
    expect(screen.getByText('✓ Привязано: 5, пропущено: 1')).toBeInTheDocument();
    expect(externalApi.taskStatus).not.toHaveBeenCalled();
  });

  it('снятие чекбокса передаёт resetFirst=false в runItem', async () => {
    const user = userEvent.setup();
    externalApi.getVariantRules.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'Правило А' }] }));
    render(<SyncModal user={user1} mode="variants" onClose={vi.fn()} />);
    await screen.findByText('Правило А');
    externalApi.applyVariantRules.mockResolvedValue(respOk({ success: true, data: { linked: 0, skipped: 0 } }));

    await user.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });

    expect(externalApi.applyVariantRules).toHaveBeenCalledWith(1, false);
  });

  it('formatResult дописывает ", сброшено: N", если result.data.reset задан', async () => {
    externalApi.getVariantRules.mockResolvedValue(respOk({ success: true, data: [{ id: 1, name: 'A' }] }));
    render(<SyncModal user={user1} mode="variants" onClose={vi.fn()} />);
    await screen.findByText('A');
    externalApi.applyVariantRules.mockResolvedValue(respOk({ success: true, data: { linked: 5, skipped: 1, reset: 10 } }));

    await act(async () => { fireEvent.click(screen.getByText('Запустить')); await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByText('✓ Привязано: 5, пропущено: 1, сброшено: 10')).toBeInTheDocument();
  });
});

describe('SyncModal — push_to_site mode', () => {
  const user1 = userWith('external.push_to_site');

  describe('проверка цепочек перед отправкой', () => {
    const run = async (summary) => {
      catalogApi.productTypes.mockResolvedValue({ ok: true, data: [{ id: 1, name: 'Завесы', slug: 'zavesy' }] });
      catalogApi.chainSummary.mockResolvedValue({ ok: true, data: summary });
      externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
      render(<SyncModal user={user1} mode="push_to_site" onClose={vi.fn()} />);
      await screen.findByText('Завесы');
      await userEvent.click(screen.getAllByText('Запустить')[0]);
    };

    it('есть ошибки → подтверждение; «Отмена» не отправляет', async () => {
      await run([{ id: 1, name: 'Завесы', slug: 'zavesy', errors: [{ code: 'x', message: 'Дыра в цепочке' }] }]);
      expect(await screen.findByText(/Дыра в цепочке/)).toBeInTheDocument();
      await userEvent.click(screen.getByText('Отмена'));
      expect(externalApi.pushToSite).not.toHaveBeenCalled();
    });

    it('есть ошибки → «Подтвердить» отправляет', async () => {
      await run([{ id: 1, name: 'Завесы', slug: 'zavesy', errors: [{ code: 'x', message: 'Дыра в цепочке' }] }]);
      await userEvent.click(await screen.findByText('Подтвердить'));
      await waitFor(() => expect(externalApi.pushToSite).toHaveBeenCalledWith(null, 'zavesy'));
    });

    it('ошибок нет → отправка без вопросов', async () => {
      await run([{ id: 1, name: 'Завесы', slug: 'zavesy', errors: [] }]);
      await waitFor(() => expect(externalApi.pushToSite).toHaveBeenCalled());
    });
  });

  // flush(), а не findByText — под fake timers (formatResult-тесты ниже) findByText
  // виснет: его внутренний waitFor опирается на реальные таймеры (см. flush в шапке файла).
  const setup = async (types = [{ id: 1, name: 'Завесы', slug: 'zavesy' }]) => {
    catalogApi.productTypes.mockResolvedValue({ ok: true, data: types });
    render(<SyncModal user={user1} mode="push_to_site" onClose={vi.fn()} />);
    await flush();
  };

  it('loadItems: только разделы из catalogApi.productTypes(), без «Весь каталог»', async () => {
    await setup();
    expect(screen.queryByText('Весь каталог')).not.toBeInTheDocument();
    expect(screen.getByText('Завесы')).toBeInTheDocument();
  });

  it('пагинированный ответ (data.results) тоже поддерживается', async () => {
    catalogApi.productTypes.mockResolvedValue({
      ok: true,
      data: { results: [{ id: 1, name: 'Завесы', slug: 'zavesy' }] },
    });
    render(<SyncModal user={user1} mode="push_to_site" onClose={vi.fn()} />);
    expect(await screen.findByText('Завесы')).toBeInTheDocument();
  });

  it('запуск конкретного раздела вызывает pushToSite(null, slug)', async () => {
    await setup();
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));

    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]); // «Завесы»
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(externalApi.pushToSite).toHaveBeenCalledWith(null, 'zavesy');
  });

  it('formatResult: "✓ Отправлено N товаров" при готовности задачи', async () => {
    vi.useFakeTimers();
    await setup();
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(
      respOk({ success: true, data: { ready: true, result: { success: true, pushed: 42 } } })
    );

    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(screen.getByText('✓ Отправлено 42 товаров')).toBeInTheDocument();
  });

  it('formatResult показывает "✗ Ошибка: ..." при неуспехе задачи', async () => {
    vi.useFakeTimers();
    await setup();
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(
      respOk({ success: true, data: { ready: true, result: { success: false, error: 'Сайт недоступен' } } })
    );

    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(screen.getByText('✗ Ошибка: Сайт недоступен')).toBeInTheDocument();
  });

  it('ошибка-объект {code, message} (ALREADY_RUNNING) → message, красным', async () => {
    vi.useFakeTimers();
    await setup();
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(respOk({
      success: true,
      data: { ready: true, result: { success: false, error: { code: 'ALREADY_RUNNING', message: 'Синхронизация уже выполняется' } } },
    }));

    await act(async () => {
      fireEvent.click(screen.getAllByText('Запустить')[0]);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    const msg = screen.getByText('✗ Ошибка: Синхронизация уже выполняется');
    expect(msg).toHaveClass('text-red-500');
  });

  it('"Запустить все" — один вызов pushToSite(null, null), без разделов', async () => {
    await setup([{ id: 1, name: 'Завесы', slug: 'zavesy' }, { id: 2, name: 'Тепловентиляторы', slug: 'tv' }]);
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));

    await act(async () => {
      fireEvent.click(screen.getByText('Запустить все'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(externalApi.pushToSite).toHaveBeenCalledTimes(1);
    expect(externalApi.pushToSite).toHaveBeenCalledWith(null, null);
  });

  it('"Запустить все": preflight срабатывает (подтверждение по всем разделам), «Отмена» не отправляет', async () => {
    catalogApi.chainSummary.mockResolvedValue({ ok: true, data: [{ id: 1, name: 'Завесы', slug: 'zavesy', errors: [{ code: 'x', message: 'Дыра в цепочке' }] }] });
    await setup();
    await userEvent.click(screen.getByText('Запустить все'));
    expect(await screen.findByText(/Дыра в цепочке/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('Отмена'));
    expect(externalApi.pushToSite).not.toHaveBeenCalled();
  });

  it('"Запустить все": «Подтвердить» отправляет pushToSite(null, null), статус виден в окне', async () => {
    catalogApi.chainSummary.mockResolvedValue({ ok: true, data: [{ id: 1, name: 'Завесы', slug: 'zavesy', errors: [{ code: 'x', message: 'Дыра в цепочке' }] }] });
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    await setup();
    await userEvent.click(screen.getByText('Запустить все'));
    await userEvent.click(await screen.findByText('Подтвердить'));
    await waitFor(() => expect(externalApi.pushToSite).toHaveBeenCalledTimes(1));
    expect(externalApi.pushToSite).toHaveBeenCalledWith(null, null);
    expect(await screen.findByText('Выполняется...')).toBeInTheDocument();
  });

  it('deactivate_all: чекбокс по умолчанию выключен', async () => {
    await setup();
    expect(screen.getByRole('checkbox', { name: /Разрешить снять/ })).not.toBeChecked();
  });

  it('deactivate_all: запуск раздела не шлёт флаг, даже если чекбокс включён', async () => {
    await setup();
    catalogApi.chainSummary.mockResolvedValue({ ok: true, data: [] });
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Разрешить снять/ }));

    await userEvent.click(screen.getAllByText('Запустить')[0]);

    await waitFor(() => expect(externalApi.pushToSite).toHaveBeenCalledWith(null, 'zavesy'));
  });

  it('deactivate_all: «Запустить все» с чекбоксом спрашивает подтверждение, «Отмена» не отправляет', async () => {
    await setup();
    await userEvent.click(screen.getByRole('checkbox', { name: /Разрешить снять/ }));
    await userEvent.click(screen.getByText('Запустить все'));

    expect(await screen.findByText(/сайт будет очищен/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('Отмена'));
    expect(externalApi.pushToSite).not.toHaveBeenCalled();
  });

  it('deactivate_all: «Запустить все» с подтверждением шлёт pushToSite(null, null, {deactivateAll:true})', async () => {
    await setup();
    externalApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Разрешить снять/ }));
    await userEvent.click(screen.getByText('Запустить все'));
    await userEvent.click(await screen.findByText('Подтвердить'));

    await waitFor(() => expect(externalApi.pushToSite).toHaveBeenCalledWith(
      null, null, { deactivateAll: true },
    ));
  });
});

describe('SyncModal — дилеры', () => {
  const user1 = userWith('portal.page.dealers');
  // Портал отвечает только task_id, итог приходит из результата celery-задачи
  const taskReady = (result) => respOk({ success: true, data: { ready: true, result } });

  it('один пункт «Все активные партнёры», запуск шлёт pushToSite и показывает итог из задачи', async () => {
    vi.useFakeTimers();
    dealersApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(taskReady({ success: true, total: 3 }));
    render(<SyncModal user={user1} mode="dealers_push" onClose={vi.fn()} />);
    await flush();
    expect(screen.getByText('Все активные партнёры')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(dealersApi.pushToSite).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Выполняется...')).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(externalApi.taskStatus).toHaveBeenCalledWith('t1');
    expect(screen.getByText('✓ Отправлено партнёров: 3')).toBeInTheDocument();
  });

  it('нулевой итог из задачи тоже показывается (и это не «поле не пришло»)', async () => {
    vi.useFakeTimers();
    dealersApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't2' } }));
    externalApi.taskStatus.mockResolvedValue(taskReady({ success: true, total: 0 }));
    render(<SyncModal user={user1} mode="dealers_push" onClose={vi.fn()} />);
    await flush();

    await act(async () => {
      fireEvent.click(screen.getByText('Запустить все'));
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    expect(dealersApi.pushToSite).toHaveBeenCalledTimes(1);
    expect(screen.getByText('✓ Отправлено партнёров: 0')).toBeInTheDocument();
  });

  it('ошибка задачи (вебхук не ушёл) — красный текст, а не ноль', async () => {
    vi.useFakeTimers();
    dealersApi.pushToSite.mockResolvedValue(respOk({ success: true, data: { task_id: 't3' } }));
    externalApi.taskStatus.mockResolvedValue(taskReady({ success: false, error: 'Сайт недоступен' }));
    render(<SyncModal user={user1} mode="dealers_push" onClose={vi.fn()} />);
    await flush();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });

    const msg = screen.getByText('✗ Сайт недоступен');
    expect(msg).toHaveClass('text-red-500');
  });

  it('ошибка 403 показывается в строке результата', async () => {
    dealersApi.pushToSite.mockResolvedValue({ ok: false, status: 403, data: { detail: 'Недостаточно прав' } });
    render(<SyncModal user={user1} mode="dealers_push" onClose={vi.fn()} />);
    await screen.findByText('Все активные партнёры');

    await userEvent.click(screen.getByRole('button', { name: 'Запустить' }));

    expect(await screen.findByText('Недостаточно прав')).toBeInTheDocument();
  });
  it('без portal.page.dealers модалка не рендерится', async () => {
    const { container } = render(<SyncModal user={userWith()} mode="dealers_push" onClose={vi.fn()} />);
    await flush();
    expect(container).toBeEmptyDOMElement();
    expect(dealersApi.pushToSite).not.toHaveBeenCalled();
  });
});

describe('SyncModal — графики', () => {
  const user1 = userWith('external.push_to_site');
  const taskReady = (result) => respOk({ success: true, data: { ready: true, result } });

  const runFanCharts = async (result) => {
    vi.useFakeTimers();
    externalApi.pushFanCharts.mockResolvedValue(respOk({ success: true, data: { task_id: 'fan-1' } }));
    externalApi.taskStatus.mockResolvedValue(taskReady(result));
    render(<SyncModal user={user1} mode="fan_charts" onClose={vi.fn()} />);
    await flush();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  };

  it('старый формат итога: показывает total', async () => {
    await runFanCharts({ success: true, total: 7 });

    const msg = screen.getByText('✓ Отправлено графиков: 7');
    expect(msg).toHaveClass('text-emerald-500');
    expect(msg).not.toHaveTextContent('undefined');
  });

  it('новый успешный итог: показывает pushed/total и батчи', async () => {
    await runFanCharts({
      success: true, total: 10, pushed: 8, batches: 2, errors: [],
    });

    const msg = screen.getByText('✓ Отправлено графиков: 8 из 10, батчей: 2');
    expect(msg).toHaveClass('text-emerald-500');
  });

  it('частичная ошибка при SUCCESS: красная строка с pushed/total и error', async () => {
    await runFanCharts({
      success: false, total: 10, pushed: 8, batches: 2,
      errors: [{ batch: 2, error: 'timeout' }], error: 'Сайт недоступен',
    });

    const msg = screen.getByText('✗ Отправлено графиков: 8 из 10: Сайт недоступен');
    expect(msg).toHaveClass('text-red-500');
    expect(msg).not.toHaveTextContent('undefined');
  });

  it('ошибка без error показывает безопасный общий fallback', async () => {
    await runFanCharts({ success: false, total: 10, pushed: 4, batches: 1 });

    expect(screen.getByText('✗ Отправлено графиков: 4 из 10: Ошибка')).toHaveClass('text-red-500');
  });
});

describe('SyncModal — extract mode (PDF)', () => {
  const user1 = userWith('pdf.spec.write');

  const setupWithItem = async () => {
    selectionApi.extractConfigs.mockResolvedValue(respOk({
      success: true,
      data: [{ slug: 'zavesy', name: 'Воздушные завесы', strategy: 'words' }],
    }));
    render(<SyncModal user={user1} mode="extract" onClose={vi.fn()} />);
    await screen.findByText('Воздушные завесы');
  };

  it('выбор PDF-файла показывает имя и кнопку "Обработать"', async () => {
    await setupWithItem();
    const file = new File(['x'], 'passport.pdf', { type: 'application/pdf' });
    fireEvent.change(document.getElementById('extract-file-zavesy'), { target: { files: [file] } });

    expect(screen.getByText('passport.pdf')).toBeInTheDocument();
    expect(screen.getByText('Обработать')).toBeInTheDocument();
  });

  // Поллинг extract/dxf_import идёт через динамический import('../../api/selection')
  // внутри setInterval-колбэка — vi.advanceTimersByTimeAsync не успевает прокачать
  // микротаски динамического импорта и тест виснет до таймаута. Используем реальные
  // таймеры + findByText с увеличенным timeout вместо fake timers (~2с интервал компонента).
  it('успешная обработка: extractUpload → async-задача → поллинг → "✓ Найдено: N моделей"', async () => {
    await setupWithItem();
    const file = new File(['x'], 'p.pdf');
    fireEvent.change(document.getElementById('extract-file-zavesy'), { target: { files: [file] } });

    selectionApi.extractUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tE' } }));
    selectionApi.extractStatus.mockResolvedValue(respOk({ success: true, data: { status: 'COMPLETED', items_found: 7 } }));

    await act(async () => {
      fireEvent.click(screen.getByText('Обработать'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(selectionApi.extractUpload).toHaveBeenCalledWith('zavesy', file);

    expect(await screen.findByText('✓ Найдено: 7 моделей', {}, { timeout: 3000 })).toBeInTheDocument();
  }, 8000);

  it('провал задачи показывает error_log.error с фолбэком "Ошибка"', async () => {
    await setupWithItem();
    fireEvent.change(document.getElementById('extract-file-zavesy'), { target: { files: [new File(['x'], 'p.pdf')] } });
    selectionApi.extractUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tE' } }));
    selectionApi.extractStatus.mockResolvedValue(
      respOk({ success: true, data: { status: 'FAILED', error_log: { error: 'Битый PDF' } } })
    );

    await act(async () => { fireEvent.click(screen.getByText('Обработать')); await Promise.resolve(); await Promise.resolve(); });

    expect(await screen.findByText('✗ Битый PDF', {}, { timeout: 3000 })).toBeInTheDocument();
  }, 8000);

  it('после готовности показывает Dry run / Применить, использующие taskId завершённой задачи', async () => {
    await setupWithItem();
    fireEvent.change(document.getElementById('extract-file-zavesy'), { target: { files: [new File(['x'], 'p.pdf')] } });
    selectionApi.extractUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tE' } }));
    selectionApi.extractStatus.mockResolvedValue(respOk({ success: true, data: { status: 'COMPLETED', items_found: 3 } }));

    await act(async () => { fireEvent.click(screen.getByText('Обработать')); await Promise.resolve(); await Promise.resolve(); });
    await screen.findByText('✓ Найдено: 3 моделей', {}, { timeout: 3000 });

    selectionApi.extractApply.mockResolvedValue({
      data: { success: true, data: { matched: 3, created: 2, updated: 1 } },
    });
    await act(async () => { fireEvent.click(screen.getByText('Dry run')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.extractApply).toHaveBeenCalledWith('tE', true);
    // getNodeText учитывает только прямые текстовые узлы элемента — текст span'а
    // "dry run · " не входит в textContent родительского <p> для целей getByText,
    // и сам span после нормализации (trim) теряет конечный пробел
    expect(screen.getByText(/dry run/)).toBeInTheDocument();
    expect(screen.getByText(/найдено 3 · создано 2 · обновлено 1/)).toBeInTheDocument();
  }, 8000);
});

describe('SyncModal — dxf_import mode', () => {
  const user1 = userWith('portal.chart.write');

  const setup = async () => {
    render(<SyncModal user={user1} mode="dxf_import" onClose={vi.fn()} />);
    await screen.findByText('DXF-файлы вентиляторов');
  };

  const attachFile = (name = 'КЭВ-1.dxf') => {
    const file = new File(['x'], name);
    fireEvent.change(document.getElementById('dxf-file-dxf'), { target: { files: [file] } });
    return file;
  };

  it('без выбранных файлов кнопка "Импортировать" не рендерится', async () => {
    await setup();
    expect(screen.queryByText('Импортировать')).not.toBeInTheDocument();
  });

  it('exists=true показывает предупреждение с "Заменить"/"Добавить кривые", импорт ещё не запущен', async () => {
    await setup();
    attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [{ id: 1 }] } });

    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.dxfCheckExists).toHaveBeenCalledWith('КЭВ-1');
    expect(screen.getByText('График уже существует в БД')).toBeInTheDocument();
    expect(selectionApi.dxfImportUpload).not.toHaveBeenCalled();
  });

  it('"Заменить" запускает runDxfImport с merge=false', async () => {
    await setup();
    const file = attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [{ id: 1 }] } });
    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));
    await act(async () => { fireEvent.click(screen.getByText('Заменить')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.dxfImportUpload).toHaveBeenCalledWith([file], 'КЭВ-1', 20.0, true, false, undefined);
    expect(screen.queryByText('График уже существует в БД')).not.toBeInTheDocument();
  });

  it('"Добавить кривые" запускает runDxfImport с merge=true', async () => {
    await setup();
    const file = attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [{ id: 1 }] } });
    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));
    await act(async () => { fireEvent.click(screen.getByText('Добавить кривые')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.dxfImportUpload).toHaveBeenCalledWith([file], 'КЭВ-1', 20.0, true, true, undefined);
  });

  it('exists=false запускает импорт напрямую, без предупреждения', async () => {
    await setup();
    const file = attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [] } });
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));

    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    expect(screen.queryByText('График уже существует в БД')).not.toBeInTheDocument();
    expect(selectionApi.dxfImportUpload).toHaveBeenCalledWith([file], 'КЭВ-1', 20.0, true, false, undefined);
  });

  it('явно указанный External ID переопределяет имя, взятое из файла', async () => {
    await setup();
    attachFile('some-file.dxf');
    await userEvent.setup().type(
      screen.getByPlaceholderText('External ID (если пусто — из имени файла)'),
      'КЭВ-Кастом'
    );
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [] } });
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));

    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.dxfCheckExists).toHaveBeenCalledWith('КЭВ-Кастом');
  });

  // Реальные таймеры — см. комментарий в блоке extract mode: динамический
  // import() внутри интервала не дружит с vi.advanceTimersByTimeAsync.
  it('поллинг ready: успех → "✓ Файлов: X, ошибок: Y"', async () => {
    await setup();
    attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [] } });
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));
    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    selectionApi.dxfImportStatus.mockResolvedValue(
      respOk({ success: true, data: { status: 'COMPLETED', files_done: 4, files_failed: 1 } })
    );

    expect(await screen.findByText('✓ Файлов: 4, ошибок: 1', {}, { timeout: 3000 })).toBeInTheDocument();
  }, 8000);

  it('поллинг ready: провал → "✗ Ошибка импорта"', async () => {
    await setup();
    attachFile();
    selectionApi.dxfCheckExists.mockResolvedValue({ ok: true, data: { results: [] } });
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tD' } }));
    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    selectionApi.dxfImportStatus.mockResolvedValue(
      respOk({ success: true, data: { status: 'FAILED' } })
    );

    expect(await screen.findByText('✗ Ошибка импорта', {}, { timeout: 3000 })).toBeInTheDocument();
  }, 8000);

  it('XLSX: accept принимает .xlsx, External ID скрыт с подсказкой', async () => {
    await setup();
    const input = document.getElementById('dxf-file-dxf');
    expect(input.getAttribute('accept')).toBe('.dxf,.xlsx,.json');
    expect(input.multiple).toBe(true);

    attachFile('Канальные_90_графики.xlsx');

    expect(screen.queryByPlaceholderText('External ID (если пусто — из имени файла)')).not.toBeInTheDocument();
    expect(screen.getByText('External ID — из заголовков листов')).toBeInTheDocument();
  });

  it('XLSX: импорт сразу без dxfCheckExists, product из имени без .xlsx, merge=false', async () => {
    await setup();
    const file = attachFile('Канальные_90_графики.xlsx');
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tX' } }));

    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    expect(selectionApi.dxfCheckExists).not.toHaveBeenCalled();
    expect(selectionApi.dxfImportUpload).toHaveBeenCalledWith(
      [file], 'Канальные_90_графики', 20.0, true, false, undefined
    );
  });

  it('XLSX: поллинг COMPLETED с charts_total → "✓ Файлов: X, графиков: N, ошибок: Y"', async () => {
    await setup();
    attachFile('Канальные_90_графики.xlsx');
    selectionApi.dxfImportUpload.mockResolvedValue(respOk({ success: true, data: { task_id: 'tX' } }));
    await act(async () => { fireEvent.click(screen.getByText('Импортировать')); await Promise.resolve(); await Promise.resolve(); });

    selectionApi.dxfImportStatus.mockResolvedValue(
      respOk({ success: true, data: { status: 'COMPLETED', files_done: 1, files_failed: 0, result: { charts_total: 17 } } })
    );

    expect(await screen.findByText('✓ Файлов: 1, графиков: 17, ошибок: 0', {}, { timeout: 3000 })).toBeInTheDocument();
  }, 8000);
});

describe('SyncModal — Медиа → S3', () => {
  it('список типов — только sync_to_s3 (+ hero_video), accepts_images без флага не попадает', async () => {
    mediaApi.getFormData.mockResolvedValue(respOk({ doc_types: [
      { code: 'bim', name: 'BIM модель', accepts_images: true, sync_to_s3: false },
      { code: 'gallery', name: 'Галерея', accepts_images: true, sync_to_s3: true },
      { code: 'catalog_book', name: 'Каталог (издание)', accepts_images: false, sync_to_s3: true },
      { code: 'category_image', name: 'Фото категории', accepts_images: true, sync_to_s3: true },
      { code: 'hero_video', name: 'Видео', accepts_images: false, sync_to_s3: false },
      { code: 'passport', name: 'Паспорт', accepts_images: false, sync_to_s3: false },
    ] }));
    render(<SyncModal user={userWith('portal.s3.upload')} mode="s3_media" onClose={vi.fn()} />);

    expect(await screen.findByText('Галерея (полная синхронизация)')).toBeInTheDocument();
    expect(screen.getByText('Каталог (издание) (полная синхронизация)')).toBeInTheDocument();
    expect(screen.getByText('Фото категории (полная синхронизация)')).toBeInTheDocument();
    expect(screen.getByText('Видео (полная синхронизация)')).toBeInTheDocument();
    expect(screen.queryByText(/BIM модель/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Паспорт/)).not.toBeInTheDocument();
  });
});

describe('SyncModal — catalog: «Проверить все»', () => {
  const user1 = userWith('external.sync_catalog');
  const folders = [
    { id: 1, name: 'Папка 1', product_type_slug: 'heaters', product_type_name: 'Тепловентиляторы' },
    { id: 2, name: 'Папка 2', product_type_slug: 'curtains', product_type_name: 'Завесы' },
  ];
  const setup = async (list = folders) => {
    externalApi.getSyncConfigs.mockResolvedValue(respOk({ success: true, data: list }));
    externalApi.missingProducts.mockResolvedValue(respOk({ success: true, data: { task_id: 't1' } }));
    externalApi.taskStatus.mockResolvedValue(respOk({ success: true, data: { ready: true, status: 'SUCCESS',
      result: { success: true, configs: [{ name: 'Папка 1' }], checked: 3, errors: [], missing: [] } } }));
    render(<SyncModal user={user1} mode="catalog" onClose={vi.fn()} />);
    await flush();
  };

  it('кнопка рядом с «Запустить все» проверяет все типы одним нажатием', async () => {
    await setup();
    expect(screen.getByText('Запустить все')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Проверить все'));
    await waitFor(() => expect(externalApi.missingProducts).toHaveBeenCalledWith('heaters'));
    expect(externalApi.missingProducts).toHaveBeenCalledWith('curtains');
    expect((await screen.findAllByText(/Проверено товаров: 3/))).toHaveLength(2);
  });

  it('без папок с типом продукции кнопка задизейблена', async () => {
    await setup([{ id: 1, name: 'Папка без типа' }]);
    expect(screen.queryByText('Тепловентиляторы')).not.toBeInTheDocument();
    expect(screen.getByText('Проверить все')).toBeDisabled();
  });
});
