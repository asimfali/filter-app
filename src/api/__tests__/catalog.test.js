import { describe, it, expect, vi, beforeEach } from 'vitest';
import { catalogApi } from '../catalog';
import { apiFetch } from '../auth';

vi.mock('../auth', () => ({ apiFetch: vi.fn(), tokenStorage: { getAccess: () => 't' } }));

beforeEach(() => vi.clearAllMocks());

describe('catalogApi.pushGtinTo1C', () => {
    it('POSTит product_ids и возвращает status вместе с data', async () => {
        apiFetch.mockResolvedValue({
            ok: true, status: 200,
            json: async () => ({ success: true, data: { task_id: 't1', total: 2, message: 'Запущена отправка GTIN 2 товаров в 1С' } }),
        });

        const res = await catalogApi.pushGtinTo1C([1, 2]);

        expect(apiFetch).toHaveBeenCalledWith('/api/v1/catalog/products/push-gtin-to-1c/', {
            method: 'POST',
            body: JSON.stringify({ product_ids: [1, 2] }),
        });
        expect(res).toEqual({
            ok: true, status: 200,
            data: { success: true, data: { task_id: 't1', total: 2, message: 'Запущена отправка GTIN 2 товаров в 1С' } },
        });
    });

    it('403 без права: возвращает status и DRF-конверт как есть', async () => {
        apiFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ detail: 'Нет права на отправку GTIN в 1С.' }) });
        const res = await catalogApi.pushGtinTo1C([1]);
        expect(res).toEqual({ ok: false, status: 403, data: { detail: 'Нет права на отправку GTIN в 1С.' } });
    });
});

describe('catalogApi — справочные оси в редакторе привязок', () => {
    const okJson = (data) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });

    it('currentValuesByProduct POSTит product_ids + axis_ids в current-parameters', async () => {
        apiFetch.mockResolvedValue(okJson({ by_product: {}, parent_ok: {} }));
        const res = await catalogApi.currentValuesByProduct([1, 2], [7]);
        expect(apiFetch).toHaveBeenCalledWith('/api/v1/catalog/products/current-parameters/', {
            method: 'POST',
            body: JSON.stringify({ product_ids: [1, 2], axis_ids: [7] }),
        });
        expect(res).toEqual({ ok: true, data: { success: true, data: { by_product: {}, parent_ok: {} } } });
    });

    it('detachAxisFromProducts: массив осей — axis_ids, одна ось — axis_id (старый формат)', async () => {
        apiFetch.mockResolvedValue(okJson({ deleted: 3 }));
        await catalogApi.detachAxisFromProducts([1], [7, 9]);
        expect(apiFetch).toHaveBeenLastCalledWith('/api/v1/catalog/products/detach-axis-from-products/', {
            method: 'POST',
            body: JSON.stringify({ product_ids: [1], axis_ids: [7, 9] }),
        });
        await catalogApi.detachAxisFromProducts([1], 7);
        expect(apiFetch).toHaveBeenLastCalledWith('/api/v1/catalog/products/detach-axis-from-products/', {
            method: 'POST',
            body: JSON.stringify({ product_ids: [1], axis_id: 7 }),
        });
    });
});

describe('catalogApi — наборы характеристик (SpecSet)', () => {
  it('specDefinitions/specSets читают по product_type', async () => {
    apiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    await catalogApi.specDefinitions(3);
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/catalog/spec-definitions/?product_type=3');
    await catalogApi.specSets(3);
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/catalog/spec-sets/?product_type=3');
  });

  it('specSetCreate POST, specSetUpdate PATCH, specSetRemove DELETE', async () => {
    apiFetch.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 7 }) });
    await catalogApi.specSetCreate({ product_type: 3, name: 'A' });
    expect(apiFetch).toHaveBeenLastCalledWith('/api/v1/catalog/spec-sets/', {
      method: 'POST',
      body: JSON.stringify({ product_type: 3, name: 'A' }),
    });

    apiFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 7 }) });
    await catalogApi.specSetUpdate(7, { name: 'B' });
    expect(apiFetch).toHaveBeenLastCalledWith('/api/v1/catalog/spec-sets/7/', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'B' }),
    });

    apiFetch.mockResolvedValueOnce({ ok: true, status: 204, json: async () => { throw new Error('no body'); } });
    const res = await catalogApi.specSetRemove(7);
    expect(apiFetch).toHaveBeenLastCalledWith('/api/v1/catalog/spec-sets/7/', { method: 'DELETE' });
    expect(res).toEqual({ ok: true, status: 204, data: null });
  });
});
