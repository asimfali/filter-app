import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSeriesMaster } from '../useSeriesMaster';
import { catalogApi } from '../../api/catalog';

vi.mock('../../api/catalog', () => ({
  catalogApi: {
    masterConfig: vi.fn(),
    masterConfigs: vi.fn(),
    masterConfigDetail: vi.fn(),
    masterConfigKeyAxes: vi.fn(),
    generateSeriesRules: vi.fn(),
    createSeriesTemplate: vi.fn(),
    createSeriesProducts: vi.fn(),
  },
}));

const ok = (data) => ({ ok: true, data: { success: true, data } });

const makeConfig = (id, name) => ({
  id,
  name,
  prefix: '',
  series_prefix_len: 0,
  fixed_axes: [],
  varies_axes: [],
  name_positions: [],
  has_power: false,
  has_network: false,
  heating_axis_code: '',
  power_not_required_for: [],
  axes: {},
});

beforeEach(() => {
  vi.clearAllMocks();
  catalogApi.masterConfigKeyAxes.mockResolvedValue(ok([]));
});

describe('useSeriesMaster — несколько конфигов мастера', () => {
  it('загружает список и ждёт выбора, когда конфигов несколько', async () => {
    const { result } = renderHook(() => useSeriesMaster());
    catalogApi.masterConfigs.mockResolvedValue(ok([
      { id: 101, name: 'ВРН-ДУ' },
      { id: 102, name: 'ВЦ 4-70' },
    ]));

    act(() => { result.current.setProductType({ id: 1, name: 'Вентиляторы' }); });
    await waitFor(() => expect(result.current.configLoading).toBe(false));

    expect(result.current.masterConfigs).toHaveLength(2);
    expect(result.current.masterConfig).toBeNull();
    expect(catalogApi.masterConfigDetail).not.toHaveBeenCalled();

    catalogApi.masterConfigDetail.mockResolvedValue(ok(makeConfig(102, 'ВЦ 4-70')));
    await act(async () => { await result.current.selectMasterConfig(102); });

    expect(result.current.masterConfig.id).toBe(102);
    expect(catalogApi.masterConfigDetail).toHaveBeenCalledWith(102);
  });

  it('единственный конфиг загружается автоматически', async () => {
    const { result } = renderHook(() => useSeriesMaster());
    catalogApi.masterConfigs.mockResolvedValue(ok([{ id: 101, name: 'ВРН-ДУ' }]));
    catalogApi.masterConfigDetail.mockResolvedValue(ok(makeConfig(101, 'ВРН-ДУ')));

    act(() => { result.current.setProductType({ id: 1, name: 'Вентиляторы' }); });

    await waitFor(() => expect(result.current.masterConfig?.id).toBe(101));
    expect(result.current.masterConfigs).toHaveLength(1);
  });

  it('buildPayload передаёт выбранный master_config', async () => {
    const { result } = renderHook(() => useSeriesMaster());
    catalogApi.masterConfigs.mockResolvedValue(ok([{ id: 101, name: 'ВРН-ДУ' }]));
    catalogApi.masterConfigDetail.mockResolvedValue(ok(makeConfig(101, 'ВРН-ДУ')));

    act(() => { result.current.setProductType({ id: 1, name: 'Вентиляторы' }); });
    await waitFor(() => expect(result.current.masterConfig?.id).toBe(101));

    expect(result.current.buildPayload().master_config).toBe(101);
  });

  it('конфиг с ключом серии подставляет фиксированное значение оси', async () => {
    const { result } = renderHook(() => useSeriesMaster());
    const config = {
      ...makeConfig(101, 'ВРН-ДУ'),
      fixed_axes: ['TYPE'],
      key_axis_code: 'TYPE',
      key_value_id: 77,
      key_value: 'ВРН-ДУ',
    };
    catalogApi.masterConfigs.mockResolvedValue(ok([{ id: 101, name: 'ВРН-ДУ' }]));
    catalogApi.masterConfigDetail.mockResolvedValue(ok(config));

    act(() => { result.current.setProductType({ id: 1, name: 'Вентиляторы' }); });
    await waitFor(() => expect(result.current.masterConfig?.id).toBe(101));

    expect(result.current.fixedValues.TYPE).toEqual({ id: 77, value: 'ВРН-ДУ' });
  });

  it('загружает все значения оси серии для выбранного типа', async () => {
    const { result } = renderHook(() => useSeriesMaster());
    catalogApi.masterConfigs.mockResolvedValue(ok([
      { id: 101, name: 'ВРН-ДУ' },
      { id: 102, name: 'ВЦ 4-70' },
    ]));
    catalogApi.masterConfigKeyAxes.mockResolvedValue(ok([
      {
        axis_code: 'TYPE',
        axis_name: 'Серия',
        values: [
          { id: 77, value: 'ВРН-ДУ', config_id: 101 },
          { id: 78, value: 'ВЦ 4-70', config_id: 102 },
          { id: 79, value: 'ВО', config_id: null },
        ],
      },
    ]));

    act(() => { result.current.setProductType({ id: 1, name: 'Вентиляторы' }); });

    await waitFor(() => expect(result.current.keyAxes).toHaveLength(1));
    expect(catalogApi.masterConfigKeyAxes).toHaveBeenCalledWith(1);
    expect(result.current.keyAxes[0].axis_code).toBe('TYPE');
    expect(result.current.keyAxes[0].values.map(v => v.value)).toEqual(['ВРН-ДУ', 'ВЦ 4-70', 'ВО']);
    expect(result.current.keyAxes[0].values[2].config_id).toBeNull();
  });
});
