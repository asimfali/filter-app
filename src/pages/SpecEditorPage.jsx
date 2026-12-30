import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { apiFetch } from '../api/auth';
import { sessionsApi } from '../api/sessions';
import { useAuth } from '../contexts/AuthContext';
import { can, PERM } from '../utils/permissions';
import { catalogApi } from '../api/catalog';
import { IconSave } from '../components/common/Icons';
import { useModals } from '../hooks/useModals';
import { useColumnPrefs } from '../hooks/useColumnPrefs';
import ColumnSettingsButton from '../components/catalog/ColumnSettingsButton';
import SpecSetsModal from '../components/catalog/SpecSetsModal';
import { findDefaultSetId, setScopeLabel } from '../utils/specSets';

const API_BASE = '/api/v1/catalog';

export default function SpecEditorPage({
    productIds,
    sessionId,          // ← если есть — обновляем, если нет — создаём
    initialChanges,     // ← изменения из черновика
    onBack,
    onReset,
    onSessionSaved,     // ← callback с id созданной/обновлённой сессии
}) {
    const { user } = useAuth();
    const canPushTo1C = can(user, PERM.CATALOG_PUSH_TO_1C);
    const canEditSets = can(user, PERM.CATALOG_SPEC_SET_WRITE);
    const { showConfirm, modals } = useModals();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [saveResult, setSaveResult] = useState(null);
    const [changes, setChanges] = useState({});
    const [pushing, setPushing] = useState(false);
    const [pushResult, setPushResult] = useState(null);
    const [pushTaskId, setPushTaskId] = useState(null);
    const [expandedParents, setExpandedParents] = useState(new Set());
    const [propagateToVariants, setPropagateToVariants] = useState(true);
    const visibleRowsRef = useRef([]);
    const variantsByParentRef = useRef({});

    // Выделение диапазона
    // selection: { defId, startRow, endRow } | null
    const [selection, setSelection] = useState([]);
    const [isDragging, setIsDragging] = useState(false);
    const [bulkValues, setBulkValues] = useState({}); // { [defId]: string } — значение для "применить ко всем"
    const [draftSessionId, setDraftSessionId] = useState(sessionId || null);
    const [draftName, setDraftName] = useState('');
    const [savingDraft, setSavingDraft] = useState(false);
    const [draftSaved, setDraftSaved] = useState(false);
    const [setsOpen, setSetsOpen] = useState(false);
    const [activeSetId, setActiveSetId] = useState(null);
    const { columns, toggle, reorder } = useColumnPrefs(
        'spec_editor', [], data?.definitions || [], [],
    );
    const dragStart = useRef(null); // { defId, rowIdx }
    const anchorCell = useRef(null); // { defId, rowIdx } — точка отсчёта для Shift

    useEffect(() => {
        if (initialChanges && Object.keys(initialChanges).length > 0) {
            setChanges(initialChanges);
        }
    }, []);

    const loadSpecs = useCallback(({ resetSet = false, silent = false } = {}) => {
        if (!productIds?.length) return;
        if (!silent) setLoading(true);
        setError(null);

        catalogApi.specsBulk(productIds)
            .then(({ data: json }) => {
                if (!json.success) {
                    setError(json.error || 'Ошибка загрузки');
                    return;
                }
                const next = json.data;
                setData(next);
                setActiveSetId(prev => {
                    if (resetSet) return findDefaultSetId(next);
                    const nextSets = next.sets || [];
                    if (prev != null && nextSets.some(s => String(s.id) === String(prev))) return prev;
                    return findDefaultSetId(next);
                });
            })
            .catch(() => setError('Ошибка сети'))
            .finally(() => { if (!silent) setLoading(false); });
    }, [productIds]);

    useEffect(() => {
        loadSpecs({ resetSet: true });
    }, [loadSpecs]);

    // Снять выделение по клику вне таблицы
    useEffect(() => {
        const handler = (e) => {
            if (!e.target.closest('table')) setSelection([]);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // ── Paste: вставка в выделенные ячейки ───────────────────────────────────
    useEffect(() => {
        const handlePaste = (e) => {
            if (!selection.length || !data) return;
            e.preventDefault();
            const text = e.clipboardData.getData('text').trim();
            if (!text) return;
            setChanges(prev => {
                const next = { ...prev };
                selection.forEach(({ defId, rowIdx }) => {
                    const product = visibleRowsRef.current[rowIdx];
                    if (!product) return;
                    const spec = product.specs[defId];
                    const key = `${product.id}:${defId}`;
                    next[key] = {
                        product_id: product.id,
                        definition_id: defId,
                        spec_id: spec?.spec_id ?? null,
                        value: text,
                    };
                    // Заполняем исполнения если галочка стоит
                    if (propagateToVariants && variantsByParentRef.current[product.id]) {
                        variantsByParent[product.id].forEach(variant => {
                            const vKey = `${variant.id}:${defId}`;
                            const vSpec = variant.specs[defId];
                            next[vKey] = {
                                product_id: variant.id,
                                definition_id: defId,
                                spec_id: vSpec?.spec_id ?? null,
                                value: text,
                            };
                        });
                    }
                });
                return next;
            });
            setSaveResult(null);
        };
        document.addEventListener('paste', handlePaste);
        return () => document.removeEventListener('paste', handlePaste);
    }, [selection, data, propagateToVariants]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!selection.length || !data || !anchorCell.current) return;
            // Не перехватываем если фокус в input
            if (document.activeElement?.tagName === 'INPUT') return;

            const anchor = anchorCell.current;
            const defIdx = definitions.findIndex(d => d.id === anchor.defId);
            const rowCount = data.products.length;
            const defCount = definitions.length;

            // "Дальний" конец текущего диапазона в колонке anchor — точка отсчёта для
            // Shift-расширения и для перемещения курсора без Shift (как в handleCellClick).
            const colRows = selection.filter(s => s.defId === anchor.defId).map(s => s.rowIdx);
            const maxRow = Math.max(anchor.rowIdx, ...colRows);
            const minRow = Math.min(anchor.rowIdx, ...colRows);
            const farRow = maxRow !== anchor.rowIdx ? maxRow : minRow;

            const rangeTo = (from, to) => {
                const [lo, hi] = from <= to ? [from, to] : [to, from];
                const cells = [];
                for (let i = lo; i <= hi; i++) cells.push({ defId: anchor.defId, rowIdx: i });
                return cells;
            };

            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const next = e.key === 'ArrowDown'
                    ? Math.min(farRow + 1, rowCount - 1)
                    : Math.max(farRow - 1, 0);
                if (e.shiftKey) {
                    // Shift+↑/↓ — расширяем диапазон от anchor до новой границы
                    setSelection(rangeTo(anchor.rowIdx, next));
                } else {
                    // ↑/↓ — перемещаем курсор, схлопывая диапазон в одну ячейку
                    anchorCell.current = { defId: anchor.defId, rowIdx: next };
                    setSelection([{ defId: anchor.defId, rowIdx: next }]);
                }
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const nextIdx = e.key === 'ArrowRight' ? defIdx + 1 : defIdx - 1;
                if (nextIdx < 0 || nextIdx >= defCount) return;
                const nextDef = definitions[nextIdx];
                const row = e.shiftKey ? farRow : Math.min(anchor.rowIdx, farRow);
                anchorCell.current = { defId: nextDef.id, rowIdx: row };
                setSelection([{ defId: nextDef.id, rowIdx: row }]);
            } else if (e.key === 'Escape') {
                setSelection([]);
                anchorCell.current = null;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [selection, data]);

    // Опрос статуса задачи
    useEffect(() => {
        if (!pushTaskId) return;

        const interval = setInterval(async () => {
            const { ok, data } = await catalogApi.taskStatus(pushTaskId);
            if (!ok || !data.success) return;

            if (data.data.ready) {
                clearInterval(interval);
                setPushTaskId(null);
                setPushing(false);
                const result = data.data.result;
                setPushResult({
                    ok: result.success,
                    message: result.success
                        ? `✓ Выгружено ${result.pushed} из ${result.total} товаров${result.errors?.length ? `, ошибок: ${result.errors.length}` : ''}`
                        : `✗ Ошибка: ${result.error}`,
                });
                setTimeout(() => setPushResult(null), 5000);
            } else if (data.data.status === 'FAILURE') {
                clearInterval(interval);
                setPushTaskId(null);
                setPushing(false);
                setPushResult({ ok: false, message: '✗ Задача завершилась с ошибкой' });
                setTimeout(() => setPushResult(null), 5000);
            }
        }, 2000);

        return () => clearInterval(interval);
    }, [pushTaskId]);


    const handlePushTo1C = () => {
        showConfirm(
            `Отправить характеристики ${products.length} товаров в 1С?\n\n` +
            `Это обновит дополнительные реквизиты номенклатуры. Действие нельзя отменить.`,
            doPushTo1C
        );
    };

    const doPushTo1C = async () => {
        setPushing(true);
        setPushResult(null);

        try {
            const res = await apiFetch(`${API_BASE}/products/push-to-1c/`, {
                method: 'POST',
                body: JSON.stringify({ product_ids: productIds }),
            });
            const json = await res.json();
            if (json.success) {
                setPushTaskId(json.data.task_id);  // ← запускаем опрос
                setPushResult({
                    ok: true,
                    message: ` Выгрузка запущена (${json.data.total} товаров)...`,
                });
            } else {
                setPushing(false);
                setPushResult({ ok: false, message: json.error || 'Ошибка' });
            }
        } catch {
            setPushing(false);
            setPushResult({ ok: false, message: 'Ошибка сети' });
        }
    };

    const handleCellChange = (productId, defId, specId, value) => {
        const key = `${productId}:${defId}`;
        setChanges(prev => {
            const next = { ...prev, [key]: { product_id: productId, definition_id: defId, spec_id: specId, value } };

            // Если галочка стоит и это родитель — копируем в исполнения
            if (propagateToVariants && variantsByParent[productId]) {
                variantsByParent[productId].forEach(variant => {
                    const vKey = `${variant.id}:${defId}`;
                    const vSpec = variant.specs[defId];
                    next[vKey] = {
                        product_id: variant.id,
                        definition_id: defId,
                        spec_id: vSpec?.spec_id ?? null,
                        value,
                    };
                });
            }
            return next;
        });
        setSaveResult(null);
    };

    const handleApplyAll = (defId) => {
        const value = (bulkValues[defId] || '').trim();
        if (!data) return;
        setChanges(prev => {
            const next = { ...prev };
            data.products.forEach(product => {
                const spec = product.specs[defId];
                const key = `${product.id}:${defId}`;
                next[key] = { product_id: product.id, definition_id: defId, spec_id: spec?.spec_id ?? null, value };
            });
            return next;
        });
        setSaveResult(null);
    };

    const handleReset = () => {
        showConfirm('Сбросить сессию и выйти из редактора?', async () => {
            if (draftSessionId) {
                await sessionsApi.remove(draftSessionId);
            }
            onBack();
        });
    };

    // ── Drag для выделения диапазона ─────────────────────────────────────────

    const handleMouseDown = (e, defId, rowIdx) => {
        if (e.button !== 0 || e.target.tagName === 'INPUT') return;
        if (e.shiftKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        document.activeElement?.blur();

        anchorCell.current = { defId, rowIdx };
        dragStart.current = { defId, rowIdx };
        setIsDragging(true);
        setSelection([{ defId, rowIdx }]);
    };

    const handleMouseEnter = (defId, rowIdx) => {
        if (!isDragging || !dragStart.current) return;
        if (dragStart.current.defId !== defId) return;

        const min = Math.min(dragStart.current.rowIdx, rowIdx);
        const max = Math.max(dragStart.current.rowIdx, rowIdx);
        const cells = [];
        for (let i = min; i <= max; i++) {
            cells.push({ defId, rowIdx: i });
        }
        setSelection(cells);
    };

    const handleCellClick = (e, defId, rowIdx) => {
        if (e.target.tagName === 'INPUT') return;

        if (e.shiftKey && anchorCell.current && anchorCell.current.defId === defId) {
            // Shift — диапазон от anchor до текущей в той же колонке
            const min = Math.min(anchorCell.current.rowIdx, rowIdx);
            const max = Math.max(anchorCell.current.rowIdx, rowIdx);
            const cells = [];
            for (let i = min; i <= max; i++) {
                cells.push({ defId, rowIdx: i });
            }
            setSelection(cells);
        } else if (e.ctrlKey || e.metaKey) {
            // Ctrl — добавляем/убираем одну ячейку
            anchorCell.current = { defId, rowIdx };
            setSelection(prev => {
                const exists = prev.some(s => s.defId === defId && s.rowIdx === rowIdx);
                if (exists) return prev.filter(s => !(s.defId === defId && s.rowIdx === rowIdx));
                return [...prev, { defId, rowIdx }];
            });
        }
    };

    const handleMouseUp = useCallback(() => {
        setIsDragging(false);
        dragStart.current = null;
    }, []);

    useEffect(() => {
        document.addEventListener('mouseup', handleMouseUp);
        return () => document.removeEventListener('mouseup', handleMouseUp);
    }, [handleMouseUp]);

    const isSelected = (defId, rowIdx) => {
        return selection.some(s => s.defId === defId && s.rowIdx === rowIdx);
    };

    // ── Сохранение ────────────────────────────────────────────────────────────

    const handleSaveDraft = async () => {
        if (!data) return;
        setSavingDraft(true);
        setDraftSaved(false);

        const sessionData = {
            page: 'spec-editor',
            product_type_id: data.product_type_id,
            product_ids: productIds,
            changes,
        };

        try {
            let result;
            if (draftSessionId) {
                // Обновляем существующую сессию
                result = await sessionsApi.update(draftSessionId, { data: sessionData });
            } else {
                // Создаём новую и сразу делаем активной
                const name = draftName.trim() || `Редактор ${new Date().toLocaleDateString('ru')}`;
                result = await sessionsApi.create('spec_editor', name, sessionData);
                if (result.id) {
                    await sessionsApi.activate(result.id);
                    setDraftSessionId(result.id);
                    onSessionSaved?.(result.id);
                }
            }
            setDraftSaved(true);
            setTimeout(() => setDraftSaved(false), 3000);
        } catch {
            // ошибка — покажем в UI
        } finally {
            setSavingDraft(false);
        }
    };

    const handleSave = async () => {
        if (!Object.keys(changes).length) return;
        setSaving(true);
        setSaveResult(null);

        try {
            const { data: json } = await catalogApi.specsBulkSave(data.product_type_id, Object.values(changes));
            if (json.success) {
                setSaveResult(json.data);
                setData(prev => {
                    const updated = { ...prev };
                    updated.products = prev.products.map(product => {
                        const newSpecs = { ...product.specs };
                        Object.values(changes).forEach(change => {
                            if (change.product_id !== product.id) return;
                            if (!change.value.trim()) {
                                delete newSpecs[change.definition_id];
                                return;
                            }
                            newSpecs[change.definition_id] = {
                                spec_id: change.spec_id || newSpecs[change.definition_id]?.spec_id,
                                value: change.value,
                                is_manual: true,
                            };
                        });
                        return { ...product, specs: newSpecs };
                    });
                    return updated;
                });
                setChanges({});
            } else {
                setSaveResult({ error: json.error });
            }
        } catch {
            setSaveResult({ error: 'Ошибка сети' });
        } finally {
            setSaving(false);
        }
    };

    const changesCount = Object.keys(changes).length;

    // ── Подсказка о выделении ─────────────────────────────────────────────────

    const selectionInfo = selection
        ? `Выделено: ${selection.length} ячеек — скопируйте значение и нажмите Ctrl+V`
        : null;

        const visibleRows = useMemo(() => {
            if (!data) return [];
            const { products } = data;
            const parentProducts = products.filter(p => !p.parent_id);
            const variantsByParent = products.reduce((acc, p) => {
                if (p.parent_id) {
                    if (!acc[p.parent_id]) acc[p.parent_id] = [];
                    acc[p.parent_id].push(p);
                }
                return acc;
            }, {});
            const rows = [];
            parentProducts.forEach(p => {
                rows.push({ ...p, _isParent: true, _hasVariants: !!variantsByParent[p.id]?.length });
                if (expandedParents.has(p.id) && variantsByParent[p.id]) {
                    variantsByParent[p.id].forEach(v => rows.push({ ...v, _isVariant: true }));
                }
            });
            visibleRowsRef.current = rows;
            return rows;
        }, [data, expandedParents]);
        
        const variantsByParent = useMemo(() => {
            if (!data) return {};
            const result = data.products.reduce((acc, p) => {
                if (p.parent_id) {
                    if (!acc[p.parent_id]) acc[p.parent_id] = [];
                    acc[p.parent_id].push(p);
                }
                return acc;
            }, {});
            variantsByParentRef.current = result;
            return result;
        }, [data]);
    

    // ── Рендер ────────────────────────────────────────────────────────────────

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24 text-gray-400 dark:text-gray-500 text-sm">
                Загрузка...
            </div>
        );
    }

    if (error) {
        return (
            <div className="max-w-4xl mx-auto">
                <button onClick={onBack}
                    className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700
                     dark:hover:text-gray-300 mb-4">
                    ← Назад
                </button>
                <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-4 text-red-600
                        dark:text-red-400 text-sm">
                    {error}
                </div>
            </div>
        );
    }

    if (!data) return null;

    const { products } = data;
    const sets = (data.sets || []).filter(s => !Array.isArray(s.definition_ids) || s.definition_ids.length > 0);
    const activeSet = sets.find(s => String(s.id) === String(activeSetId)) || null;
    const activeSetDefIds = activeSet
        ? new Set((activeSet.definition_ids || []).map(String))
        : null;
    const defById = Object.fromEntries(data.definitions.map(d => [String(d.id), d]));
    const definitions = columns
        .filter(c => c.visible && defById[c.id]
            && (!activeSetDefIds || activeSetDefIds.has(String(c.id))))
        .map(c => defById[c.id]);

    return (
        <div className="space-y-4" style={{ userSelect: 'none' }}>

            {/* Шапка */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <button onClick={onBack}
                        className="text-sm text-gray-500 dark:text-gray-400
                       hover:text-gray-700 dark:hover:text-gray-300">
                        ← Назад
                    </button>
                    {draftSessionId && (
                        <button
                            onClick={handleReset}
                            className="text-sm text-red-400 hover:text-red-600
                   dark:text-red-500 dark:hover:text-red-400 transition-colors">
                            ✕ Сбросить сессию
                        </button>
                    )}
                    <div>
                        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
                            Редактор характеристик
                        </h1>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                            {products.length} изделий · {definitions.length}
                            {definitions.length !== data.definitions.length && ` из ${data.definitions.length}`} характеристик
                            {selectionInfo && (
                                <span className="ml-3 text-violet-500">{selectionInfo}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {sets.length > 0 && (
                        <select
                            aria-label="Набор характеристик"
                            value={activeSetId != null ? String(activeSetId) : ''}
                            onChange={e => setActiveSetId(e.target.value === '' ? null : e.target.value)}
                            className="px-2 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600
                                       bg-white dark:bg-neutral-800 text-gray-900 dark:text-white
                                       focus:outline-none focus:ring-1 focus:ring-blue-500 max-w-56"
                        >
                            <option value="">Все доступные ({data.definitions.length})</option>
                            {[...sets].sort((a, b) => {
                                const so = (a.sort_order ?? 0) - (b.sort_order ?? 0);
                                return so !== 0 ? so : String(a.name || '').localeCompare(String(b.name || ''));
                            }).map(set => {
                                const count = typeof set.applicable_product_count === 'number'
                                    ? ` — ${set.applicable_product_count} из ${products.length}`
                                    : '';
                                return (
                                    <option key={set.id} value={String(set.id)} title={setScopeLabel(set)}>
                                        {set.name}{count}
                                    </option>
                                );
                            })}
                        </select>
                    )}
                    {canEditSets && (
                        <button
                            type="button"
                            onClick={() => setSetsOpen(true)}
                            title="Наборы характеристик"
                            className="px-3 py-2 text-sm rounded-lg bg-neutral-100 dark:bg-neutral-800
                                       text-gray-700 dark:text-gray-300 hover:bg-neutral-200
                                       dark:hover:bg-neutral-700 transition-colors"
                        >
                            Наборы
                        </button>
                    )}
                    <ColumnSettingsButton columns={columns} onToggle={toggle} onReorder={reorder} />
                    {saveResult && !saveResult.error && (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400">
                            ✓ Сохранено: {saveResult.created} создано, {saveResult.updated} обновлено
                            {saveResult.skipped > 0 && `, ${saveResult.skipped} пропущено`}
                        </span>
                    )}
                    {saveResult?.error && (
                        <span className="text-xs text-red-500">{saveResult.error}</span>
                    )}

                    {/* Название черновика — только если сессия ещё не сохранена */}
                    {!draftSessionId && (
                        <input
                            type="text"
                            value={draftName}
                            onChange={e => setDraftName(e.target.value)}
                            placeholder="Название черновика..."
                            className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600
                 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white
                 focus:outline-none focus:ring-1 focus:ring-violet-500 w-48"
                        />
                    )}

                    <button
                        onClick={handleSaveDraft}
                        disabled={savingDraft}
                        className="px-4 py-2 text-sm font-medium rounded-lg transition-colors
               bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white"
                    >
                        {savingDraft ? 'Сохраняю...' : draftSaved ? '✓ Черновик сохранён' : <><IconSave className="w-4 h-4 inline mr-1" />Сохранить черновик</>}
                    </button>

                    <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={propagateToVariants}
                            onChange={e => setPropagateToVariants(e.target.checked)}
                            className="rounded"
                        />
                        Заполнять исполнения
                    </label>

                    <button
                        onClick={handleSave}
                        disabled={!changesCount || saving}
                        className="px-4 py-2 text-sm font-medium rounded-lg transition-colors
               bg-blue-600 hover:bg-blue-700 disabled:opacity-40
               text-white disabled:cursor-not-allowed"
                    >
                        {saving
                            ? 'Сохраняю...'
                            : `Сохранить всё${changesCount ? ` (${changesCount})` : ''}`
                        }
                    </button>
                    {canPushTo1C && (
                        <button
                            onClick={handlePushTo1C}
                            disabled={pushing}
                            className="px-4 py-2 text-sm font-medium rounded-lg transition-colors
               bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white"
                        >
                            {pushing ? 'Отправка...' : '📤 Выгрузить в 1С'}
                        </button>
                    )}
                    {pushResult && (
                        <span className={`text-xs ${pushResult.ok ? 'text-emerald-600' : 'text-red-500'}`}>
                            {pushResult.message}
                        </span>
                    )}
                </div>
            </div>

            {/* Таблица */}
            <div className="bg-white dark:bg-neutral-900 rounded-lg shadow overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                    <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-700">
                            <th className="text-left px-4 py-3 text-xs font-medium text-gray-500
                             dark:text-gray-400 uppercase tracking-wide sticky left-0
                             bg-white dark:bg-neutral-900 z-10 min-w-48">
                                Изделие
                            </th>
                            {definitions.map(def => (
                                <th key={def.id}
                                    className="text-left px-3 py-2 text-xs font-medium text-gray-500
                             dark:text-gray-400 uppercase tracking-wide
                             whitespace-nowrap min-w-40">
                                    <div className="mb-1">{def.display_name}</div>
                                    <div className="flex items-center gap-1 normal-case">
                                        <input
                                            type="text"
                                            list={def.choices?.length ? `choices-${def.id}` : undefined}
                                            value={bulkValues[def.id] || ''}
                                            onChange={e => setBulkValues(prev => ({ ...prev, [def.id]: e.target.value }))}
                                            onKeyDown={e => { if (e.key === 'Enter') handleApplyAll(def.id); }}
                                            placeholder="Значение для всех"
                                            className="w-full px-1.5 py-0.5 text-xs font-normal rounded border
                                 border-gray-200 dark:border-gray-700 bg-white dark:bg-neutral-800
                                 text-gray-700 dark:text-gray-300 focus:outline-none
                                 focus:ring-1 focus:ring-violet-500"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handleApplyAll(def.id)}
                                            title={
                                                (bulkValues[def.id] || '').trim()
                                                    ? `Применить ко всем ${products.length}`
                                                    : `Очистить у всех ${products.length}`
                                            }
                                            className="shrink-0 px-1.5 py-0.5 text-xs font-normal rounded
                                 bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300
                                 hover:bg-violet-200 dark:hover:bg-violet-900/60"
                                        >
                                            →
                                        </button>
                                        {def.choices?.length > 0 && (
                                            <datalist id={`choices-${def.id}`}>
                                                {def.choices.map(c => <option key={c} value={c} />)}
                                            </datalist>
                                        )}
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visibleRows.map((product, rowIdx) => (
                            <tr
                                key={product.id}
                                className={`border-b border-gray-100 dark:border-gray-800
            ${rowIdx % 2 === 0 ? '' : 'bg-neutral-50/50 dark:bg-neutral-800/30'}
            ${product._isVariant ? 'opacity-70' : ''}
        `}
                            >
                                <td className="px-4 py-1.5 sticky left-0 z-10
                       bg-white dark:bg-neutral-900
                       text-gray-900 dark:text-white font-medium text-sm
                       border-r border-gray-100 dark:border-gray-800">
                                    <div className="flex items-center gap-1">
                                        {product._isVariant && (
                                            <span className="text-gray-400 dark:text-gray-500 ml-3">↳</span>
                                        )}
                                        {product._hasVariants && (
                                            <button
                                                onClick={() => setExpandedParents(prev => {
                                                    const next = new Set(prev);
                                                    next.has(product.id) ? next.delete(product.id) : next.add(product.id);
                                                    return next;
                                                })}
                                                className="text-xs text-gray-400 hover:text-blue-500 w-5 h-5
                                   flex items-center justify-center rounded"
                                            >
                                                {expandedParents.has(product.id) ? '−' : '+'}
                                            </button>
                                        )}
                                        {!product._hasVariants && !product._isVariant && (
                                            <span className="w-5" />
                                        )}
                                        {product.name}
                                    </div>
                                </td>

                                {/* Ячейки характеристик */}
                                {definitions.map(def => {
                                    const key = `${product.id}:${def.id}`;
                                    const spec = product.specs[def.id];
                                    const changed = changes[key];
                                    const currentValue = changed !== undefined
                                        ? changed.value
                                        : (spec?.value ?? '');
                                    const isDirty = changed !== undefined
                                        && changed.value !== (spec?.value ?? '');
                                    const selected = isSelected(def.id, rowIdx);

                                    return (
                                        <td
                                            key={def.id}
                                            className={`px-3 py-1 transition-colors
                        ${selected ? 'bg-violet-100 dark:bg-violet-900/30' : ''}
                      `}
                                            onMouseDown={e => handleMouseDown(e, def.id, rowIdx)}
                                            onMouseEnter={() => handleMouseEnter(def.id, rowIdx)}
                                            onClick={e => handleCellClick(e, def.id, rowIdx)}
                                        >
                                            <input
                                                type="text"
                                                list={def.choices?.length ? `choices-${def.id}` : undefined}
                                                value={currentValue}
                                                onChange={e => handleCellChange(
                                                    product.id,
                                                    def.id,
                                                    spec?.spec_id ?? null,
                                                    e.target.value,
                                                )}
                                                onFocus={() => setSelection([])}
                                                className={`
                          w-full px-2 py-1 text-sm rounded border transition-colors
                          focus:outline-none focus:ring-1 focus:ring-blue-500
                          bg-transparent
                          text-gray-900 dark:text-white
                          ${isDirty
                                                        ? 'border-blue-400 dark:border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                                        : 'border-gray-200 dark:border-gray-700'
                                                    }
                        `}
                                                placeholder="—"
                                            />
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {setsOpen && (
                <SpecSetsModal
                    productTypeId={data.product_type_id}
                    onClose={(changed) => {
                        setSetsOpen(false);
                        if (changed) loadSpecs({ resetSet: false, silent: true });
                    }}
                />
            )}

            {modals}
        </div>
    );
}