// Утилиты для наборов характеристик (SpecSet): общие для редактора и модалки настройки.

// Подпись условий набора: «Серия = ВЦ 4-70; Тип оборудования = Гибкие вставки ВГ»
// или «Общий для типа» для набора без условий.
export function setScopeLabel(set) {
    const conditions = set?.conditions || [];
    if (!conditions.length) return 'Общий для типа';
    return conditions.map(c => {
        const axisName = c.axis_name || c.axis?.name || c.axis_code || 'Ось';
        const values = (c.values || []).map(v => (typeof v === 'object' ? v.value : v));
        return `${axisName} = ${values.join(', ') || '—'}`;
    }).join('; ');
}

// Дефолтный набор для пачки: top-level default_set_id от бэка, иначе —
// первый набор с is_default (совместимость со старым/упрощённым ответом).
export function findDefaultSetId(data) {
    if (!data) return null;
    if (Object.prototype.hasOwnProperty.call(data, 'default_set_id')) {
        return data.default_set_id ?? null;
    }
    const def = (data.sets || []).find(s => s.is_default);
    return def ? def.id : null;
}
