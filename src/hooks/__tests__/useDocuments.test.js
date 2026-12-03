import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useDocuments } from '../useDocuments';
import { mediaApi } from '../../api/media';

vi.mock('../../api/media', () => ({
    mediaApi: { getDocuments: vi.fn() },
}));

const ok = (documents) => ({ ok: true, data: { documents } });

beforeEach(() => vi.clearAllMocks());

describe('useDocuments', () => {
    it('на монтировании ровно один запрос', async () => {
        // Было два: немедленный load('') и таймер 350 мс на тот же пустой поиск.
        // Второй ставил loading (список прячется) и сносил открытый редактор.
        mediaApi.getDocuments.mockResolvedValue(ok([]));
        const { result } = renderHook(() => useDocuments(''));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(mediaApi.getDocuments).toHaveBeenCalledTimes(1);
        expect(mediaApi.getDocuments).toHaveBeenCalledWith('');

        // Даём отработать возможному дебаунсу — второго запроса быть не должно
        await new Promise(r => setTimeout(r, 400));
        expect(mediaApi.getDocuments).toHaveBeenCalledTimes(1);
    });

    it('поиск дебаунсится и уходит в запрос', async () => {
        mediaApi.getDocuments.mockResolvedValue(ok([]));
        const { rerender } = renderHook(({ search }) => useDocuments(search), {
            initialProps: { search: '' },
        });
        await waitFor(() => expect(mediaApi.getDocuments).toHaveBeenCalledWith(''));

        rerender({ search: 'паспорт' });
        expect(mediaApi.getDocuments).not.toHaveBeenCalledWith('паспорт');

        await waitFor(() => expect(mediaApi.getDocuments).toHaveBeenCalledWith('паспорт'));
    });

    it('reload перезапрашивает с текущим поиском', async () => {
        mediaApi.getDocuments.mockResolvedValue(ok([]));
        const { result, rerender } = renderHook(({ search }) => useDocuments(search), {
            initialProps: { search: '' },
        });
        await waitFor(() => expect(result.current.loading).toBe(false));

        rerender({ search: 'паспорт' });
        await waitFor(() => expect(mediaApi.getDocuments).toHaveBeenCalledWith('паспорт'));

        const before = mediaApi.getDocuments.mock.calls.length;
        await result.current.reload();
        expect(mediaApi.getDocuments).toHaveBeenCalledTimes(before + 1);
        expect(mediaApi.getDocuments).toHaveBeenLastCalledWith('паспорт');
    });
});
