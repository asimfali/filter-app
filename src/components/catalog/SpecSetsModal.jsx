import { useState, useEffect, useMemo, useRef } from 'react';
import Modal from '../common/Modal';
import { useModals } from '../../hooks/useModals';
import { catalogApi } from '../../api/catalog';
import { parseError, translitSlug, unwrapList } from '../../utils';
import { inputCls } from '../../utils/styles';
import { setScopeLabel } from '../../utils/specSets';

const EMPTY_FORM = {
    id: null,
    name: '',
    slug: '',
    is_active: true,
    is_default: false,
    sort_order: 0,
    conditions: [],
    definitionIds: [],
};

const formFromSet = (set) => ({
    id: set.id,
    name: set.name || '',
    slug: set.slug || '',
    is_active: set.is_active !== false,
    is_default: !!set.is_default,
    sort_order: set.sort_order ?? 0,
    conditions: (set.conditions || []).map(c => ({
        axis: String(c.axis ?? c.axis_id ?? ''),
        values: (c.values || []).map(v => String(typeof v === 'object' ? v.id : v)),
    })),
    definitionIds: [...(set.items || [])]
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map(it => String(typeof it === 'object' ? (it.definition ?? it.definition_id ?? it.id) : it)),
});

const findSet = (sets, id) => sets.find(s => String(s.id) === String(id)) || null;

export default function SpecSetsModal({ productTypeId, onClose }) {
    const [sets, setSets] = useState([]);
    const [definitions, setDefinitions] = useState([]);
    const [axes, setAxes] = useState([]);
    const [valuesByAxis, setValuesByAxis] = useState({});
    const [selectedId, setSelectedId] = useState('new');
    const [form, setForm] = useState(EMPTY_FORM);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [setSearch, setSetSearch] = useState('');
    const [defSearch, setDefSearch] = useState('');
    const [slugTouched, setSlugTouched] = useState(false);
    const [dirty, setDirty] = useState(false);
    const changedRef = useRef(false);
    const { showConfirm, modals } = useModals();

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError('');
        Promise.all([
            catalogApi.specSets(productTypeId),
            catalogApi.specDefinitions(productTypeId),
            catalogApi.parameterAxes(productTypeId, true),
        ]).then(([setsRes, defsRes, axesRes]) => {
            if (cancelled) return;
            const failed = [setsRes, defsRes, axesRes].find(r => r && r.ok === false);
            if (failed) {
                setError(parseError(failed.data, failed.status));
                setLoading(false);
                return;
            }
            const nextSets = unwrapList(setsRes.data);
            const nextDefs = unwrapList(defsRes.data);
            const nextAxes = unwrapList(axesRes.data);
            setSets(nextSets);
            setDefinitions(nextDefs);
            setAxes(nextAxes);
            setValuesByAxis({});
            setSlugTouched(false);
            setDirty(false);
            if (nextSets.length) {
                const ordered = [...nextSets].sort((a, b) => {
                    const so = (a.sort_order ?? 0) - (b.sort_order ?? 0);
                    return so !== 0 ? so : String(a.name || '').localeCompare(String(b.name || ''));
                });
                const first = ordered.find(s => s.is_default) || ordered[0];
                setSelectedId(String(first.id));
                setForm(formFromSet(first));
            } else {
                setSelectedId('new');
                setForm({ ...EMPTY_FORM });
            }
            setLoading(false);
        }).catch(() => {
            if (cancelled) return;
            setError('Ошибка сети');
            setLoading(false);
        });
        return () => { cancelled = true; };
    }, [productTypeId]);

    const conditionAxisKey = form.conditions.map(c => String(c.axis || '')).join(',');
    useEffect(() => {
        const ids = [...new Set(form.conditions.map(c => String(c.axis || '')).filter(Boolean))];
        ids.forEach(axisId => {
            if (valuesByAxis[axisId] !== undefined) return;
            catalogApi.parameterValues(axisId).then(({ ok, data }) => {
                if (ok) {
                    setValuesByAxis(prev => ({ ...prev, [axisId]: unwrapList(data) }));
                }
            }).catch(() => {});
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [conditionAxisKey]);

    const markDirty = () => {
        setDirty(true);
        setError('');
    };

    const selectSet = (id) => {
        setSelectedId(id);
        setError('');
        setSlugTouched(false);
        setDirty(false);
        if (id === 'new') {
            setForm({ ...EMPTY_FORM });
        } else {
            const set = findSet(sets, id);
            if (set) setForm(formFromSet(set));
        }
    };

    const guardDirty = (action) => {
        if (!dirty) { action(); return; }
        showConfirm('Несохранённые изменения набора будут потеряны. Продолжить?', action);
    };

    const sortedSets = useMemo(() => [...sets].sort((a, b) => {
        const so = (a.sort_order ?? 0) - (b.sort_order ?? 0);
        return so !== 0 ? so : String(a.name || '').localeCompare(String(b.name || ''));
    }), [sets]);

    const visibleSets = useMemo(() => {
        const q = setSearch.trim().toLowerCase();
        if (!q) return sortedSets;
        return sortedSets.filter(s => String(s.name || '').toLowerCase().includes(q));
    }, [sortedSets, setSearch]);

    const groupedDefinitions = useMemo(() => {
        const q = defSearch.trim().toLowerCase();
        const filtered = definitions.filter(d => {
            if (!q) return true;
            return `${d.display_name || ''} ${d.name || ''}`.toLowerCase().includes(q);
        });
        const map = new Map();
        filtered.forEach(d => {
            const g = d.group;
            const key = g ? `group:${g.id ?? g.name}` : 'none';
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    title: g ? g.name : 'Без группы',
                    sort: g ? (g.sort_order ?? 9999) : 9999,
                    defs: [],
                });
            }
            map.get(key).defs.push(d);
        });
        return [...map.values()].sort((a, b) =>
            a.sort !== b.sort ? a.sort - b.sort : String(a.title).localeCompare(String(b.title)));
    }, [definitions, defSearch]);

    const handleNameChange = (value) => {
        setForm(prev => ({
            ...prev,
            name: value,
            slug: slugTouched ? prev.slug : translitSlug(value),
        }));
        markDirty();
    };

    const handleSlugChange = (value) => {
        setSlugTouched(true);
        setForm(prev => ({ ...prev, slug: value }));
        markDirty();
    };

    const toggleDefinition = (defId) => {
        const id = String(defId);
        setForm(prev => ({
            ...prev,
            definitionIds: prev.definitionIds.includes(id)
                ? prev.definitionIds.filter(x => x !== id)
                : [...prev.definitionIds, id],
        }));
        markDirty();
    };

    const addCondition = () => {
        setForm(prev => ({ ...prev, conditions: [...prev.conditions, { axis: '', values: [] }] }));
        markDirty();
    };

    const removeCondition = (idx) => {
        setForm(prev => ({ ...prev, conditions: prev.conditions.filter((_, i) => i !== idx) }));
        markDirty();
    };

    const changeConditionAxis = (idx, axisId) => {
        setForm(prev => ({
            ...prev,
            conditions: prev.conditions.map((c, i) => (i === idx ? { axis: axisId, values: [] } : c)),
        }));
        markDirty();
    };

    const toggleConditionValue = (idx, valueId) => {
        const id = String(valueId);
        setForm(prev => ({
            ...prev,
            conditions: prev.conditions.map((c, i) => {
                if (i !== idx) return c;
                const has = c.values.includes(id);
                return { ...c, values: has ? c.values.filter(v => v !== id) : [...c.values, id] };
            }),
        }));
        markDirty();
    };

    const validate = () => {
        if (!form.name.trim()) return 'Укажите название набора';
        const seen = new Set();
        for (const c of form.conditions) {
            if (!c.axis) return 'Выберите ось в условии';
            if (!c.values.length) return 'Выберите хотя бы одно значение для условия';
            if (seen.has(String(c.axis))) return 'Ось указана в условиях дважды';
            seen.add(String(c.axis));
        }
        return '';
    };

    const buildPayload = () => ({
        product_type: Number(productTypeId),
        name: form.name.trim(),
        slug: form.slug.trim() || translitSlug(form.name),
        is_active: form.is_active,
        is_default: form.is_default,
        sort_order: Number(form.sort_order) || 0,
        conditions: form.conditions.map(c => ({
            axis: Number(c.axis),
            values: c.values.map(Number),
        })),
        items: form.definitionIds.map((id, idx) => ({
            definition: Number(id),
            sort_order: idx,
        })),
    });

    const handleSave = async () => {
        const validationError = validate();
        if (validationError) { setError(validationError); return; }
        setSaving(true);
        setError('');
        try {
            const payload = buildPayload();
            const res = form.id
                ? await catalogApi.specSetUpdate(form.id, payload)
                : await catalogApi.specSetCreate(payload);
            if (!res.ok) {
                setError(parseError(res.data, res.status));
                return;
            }
            const saved = res.data;
            if (saved && saved.id != null) {
                setSets(prev => {
                    const exists = prev.some(s => String(s.id) === String(saved.id));
                    return exists
                        ? prev.map(s => (String(s.id) === String(saved.id) ? saved : s))
                        : [...prev, saved];
                });
                setSelectedId(String(saved.id));
                setForm(formFromSet(saved));
            }
            setDirty(false);
            setSlugTouched(false);
            changedRef.current = true;
        } catch {
            setError('Ошибка сети');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = () => {
        if (!form.id) return;
        showConfirm(`Удалить набор «${form.name}»?`, async () => {
            setSaving(true);
            setError('');
            try {
                const res = await catalogApi.specSetRemove(form.id);
                if (!res.ok) {
                    setError(parseError(res.data, res.status));
                    return;
                }
                const rest = sets.filter(s => String(s.id) !== String(form.id));
                setSets(rest);
                if (rest.length) {
                    const next = rest[0];
                    setSelectedId(String(next.id));
                    setForm(formFromSet(next));
                } else {
                    setSelectedId('new');
                    setForm({ ...EMPTY_FORM });
                }
                setDirty(false);
                setSlugTouched(false);
                changedRef.current = true;
            } catch {
                setError('Ошибка сети');
            } finally {
                setSaving(false);
            }
        });
    };

    const handleDuplicate = () => {
        const baseName = form.name.trim() || 'Набор';
        const copyName = `${baseName} (копия)`;
        setSelectedId('new');
        setForm({
            ...form,
            id: null,
            name: copyName,
            slug: translitSlug(copyName),
            is_default: false,
            conditions: form.conditions.map(c => ({ ...c, values: [...c.values] })),
            definitionIds: [...form.definitionIds],
        });
        setSlugTouched(true);
        setDirty(true);
        setError('');
    };

    const closeNow = () => onClose?.(changedRef.current);
    const handleClose = () => {
        if (!dirty) { closeNow(); return; }
        showConfirm('Закрыть без сохранения изменений?', closeNow);
    };

    const usedAxes = form.conditions.map(c => String(c.axis)).filter(Boolean);
    const selectedDefinitions = new Set(form.definitionIds);

    return (
        <>
            <Modal
                title="Наборы характеристик"
                subtitle="Наборы определяют, какие колонки показывать в редакторе для типа продукции"
                onClose={handleClose}
                maxWidth="4xl"
                scrollBody
                footer={
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-xs text-red-500 min-w-0">{error}</div>
                        <div className="flex items-center gap-2 shrink-0">
                            {form.id && (
                                <button type="button" onClick={handleDuplicate}
                                    className="px-3 py-1.5 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800
                                               text-gray-700 dark:text-gray-300 hover:bg-neutral-200 dark:hover:bg-neutral-700">
                                    Дуплицировать
                                </button>
                            )}
                            {form.id && (
                                <button type="button" onClick={handleDelete} disabled={saving}
                                    className="px-3 py-1.5 text-xs rounded-lg text-red-600 dark:text-red-400
                                               hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50">
                                    Удалить
                                </button>
                            )}
                            <button type="button" onClick={handleClose}
                                className="px-3 py-1.5 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800
                                           text-gray-700 dark:text-gray-300 hover:bg-neutral-200 dark:hover:bg-neutral-700">
                                Отмена
                            </button>
                            <button type="button" onClick={handleSave} disabled={saving}
                                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700
                                           disabled:opacity-50 text-white">
                                {saving ? 'Сохранение...' : 'Сохранить'}
                            </button>
                        </div>
                    </div>
                }
            >
                {loading ? (
                    <div className="py-16 text-center text-sm text-gray-400">Загрузка...</div>
                ) : (
                    <div className="flex gap-4">
                        <div className="w-64 shrink-0">
                            <div className="mb-2 flex gap-1.5">
                                <input
                                    type="text"
                                    value={setSearch}
                                    onChange={e => setSetSearch(e.target.value)}
                                    placeholder="Поиск наборов..."
                                    aria-label="Поиск наборов"
                                    className="min-w-0 flex-1 px-2 py-1 text-xs rounded-lg border
                                               border-gray-300 dark:border-gray-600 bg-white dark:bg-neutral-800
                                               text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                                />
                                <button
                                    type="button"
                                    onClick={() => guardDirty(() => selectSet('new'))}
                                    title="Новый набор"
                                    className="shrink-0 px-2 py-1 text-xs rounded-lg bg-blue-600 hover:bg-blue-700 text-white">
                                    +
                                </button>
                            </div>
                            <div className="space-y-1 max-h-[55vh] overflow-y-auto pr-1">
                                {!visibleSets.length && (
                                    <div className="text-xs text-gray-400 px-2 py-3">
                                        {sets.length ? 'Ничего не найдено' : 'Наборов пока нет'}
                                    </div>
                                )}
                                {visibleSets.map(set => {
                                    const active = String(set.id) === String(selectedId);
                                    return (
                                        <button
                                            type="button"
                                            key={set.id}
                                            onClick={() => {
                                                if (String(set.id) === String(selectedId)) return;
                                                guardDirty(() => selectSet(String(set.id)));
                                            }}
                                            className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors
                                                ${active
                                                    ? 'bg-blue-50 dark:bg-blue-900/30'
                                                    : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'}`}
                                        >
                                            <div className="text-xs font-medium text-gray-900 dark:text-white truncate">
                                                {set.name}
                                                {set.is_active === false && (
                                                    <span className="ml-1 text-[10px] text-gray-400">(выкл)</span>
                                                )}
                                                {set.is_default && (
                                                    <span className="ml-1 text-[10px] text-blue-500">по умолчанию</span>
                                                )}
                                            </div>
                                            <div className="text-[10px] text-gray-400 truncate">
                                                {setScopeLabel(set)}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Название</label>
                                    <input
                                        type="text"
                                        value={form.name}
                                        onChange={e => handleNameChange(e.target.value)}
                                        placeholder="Например: Гибкие вставки ВГ"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Slug</label>
                                    <input
                                        type="text"
                                        value={form.slug}
                                        onChange={e => handleSlugChange(e.target.value)}
                                        placeholder="gibkie_vstavki_vg"
                                        className={inputCls}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-xs">
                                <label className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.is_active}
                                        onChange={e => {
                                            setForm(prev => ({ ...prev, is_active: e.target.checked }));
                                            markDirty();
                                        }}
                                    />
                                    Активен
                                </label>
                                <label className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.is_default}
                                        onChange={e => {
                                            setForm(prev => ({ ...prev, is_default: e.target.checked }));
                                            markDirty();
                                        }}
                                    />
                                    По умолчанию
                                </label>
                                <label className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
                                    Порядок
                                    <input
                                        type="number"
                                        value={form.sort_order}
                                        onChange={e => {
                                            setForm(prev => ({ ...prev, sort_order: parseInt(e.target.value, 10) || 0 }));
                                            markDirty();
                                        }}
                                        className="w-16 px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600
                                                   bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                                    />
                                </label>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
                                        Условия применимости
                                    </label>
                                    <button type="button" onClick={addCondition}
                                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                                        + Добавить условие
                                    </button>
                                </div>
                                {!form.conditions.length && (
                                    <div className="text-xs text-gray-400 mb-1">
                                        Общий для типа — без условий (действует для всех товаров типа)
                                    </div>
                                )}
                                <div className="space-y-2">
                                    {form.conditions.map((cond, idx) => {
                                        const vals = valuesByAxis[String(cond.axis)] || [];
                                        return (
                                            <div key={idx} className="rounded-lg border border-gray-200 dark:border-gray-700 px-2.5 py-2">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <select
                                                        aria-label={`Ось условия ${idx + 1}`}
                                                        value={cond.axis}
                                                        onChange={e => changeConditionAxis(idx, e.target.value)}
                                                        className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600
                                                                   bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                                                    >
                                                        <option value="">— выберите ось —</option>
                                                        {axes.map(a => {
                                                            const id = String(a.id);
                                                            const taken = String(cond.axis) !== id && usedAxes.includes(id);
                                                            return (
                                                                <option key={a.id} value={id} disabled={taken}>
                                                                    {a.name}{a.code ? ` (${a.code})` : ''}
                                                                </option>
                                                            );
                                                        })}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeCondition(idx)}
                                                        className="ml-auto text-xs text-gray-400 hover:text-red-500">
                                                        ✕
                                                    </button>
                                                </div>
                                                {cond.axis && (
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {vals.map(v => {
                                                            const id = String(v.id);
                                                            const selected = cond.values.includes(id);
                                                            return (
                                                                <button
                                                                    type="button"
                                                                    key={v.id}
                                                                    onClick={() => toggleConditionValue(idx, v.id)}
                                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors
                                                                        ${selected
                                                                            ? 'bg-blue-600 text-white'
                                                                            : 'bg-neutral-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300 hover:bg-neutral-200'}`}
                                                                >
                                                                    {v.value}
                                                                </button>
                                                            );
                                                        })}
                                                        {!vals.length && (
                                                            <span className="text-[11px] text-gray-400">Загрузка значений...</span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
                                        Состав набора
                                    </label>
                                    <span className="text-[11px] text-gray-400">
                                        выбрано: {form.definitionIds.length}
                                    </span>
                                </div>
                                <input
                                    type="text"
                                    value={defSearch}
                                    onChange={e => setDefSearch(e.target.value)}
                                    placeholder="Поиск характеристик..."
                                    aria-label="Поиск характеристик"
                                    className={`${inputCls} mb-2`}
                                />
                                <div className="max-h-[35vh] overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg">
                                    {!groupedDefinitions.length && (
                                        <div className="px-3 py-4 text-xs text-gray-400 text-center">Ничего не найдено</div>
                                    )}
                                    {groupedDefinitions.map(group => (
                                        <div key={group.key}>
                                            <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wide
                                                            text-gray-400 dark:text-gray-500 bg-neutral-50 dark:bg-neutral-950 sticky top-0">
                                                {group.title}
                                            </div>
                                            {group.defs.map(d => {
                                                const id = String(d.id);
                                                const checked = selectedDefinitions.has(id);
                                                return (
                                                    <label key={d.id}
                                                        className="flex items-center gap-2 px-3 py-1 text-xs cursor-pointer
                                                                   hover:bg-neutral-50 dark:hover:bg-neutral-800">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => toggleDefinition(d.id)}
                                                        />
                                                        <span className={checked ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}>
                                                            {d.display_name || d.name}
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
            {modals}
        </>
    );
}
