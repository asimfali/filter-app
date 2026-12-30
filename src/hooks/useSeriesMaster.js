import { useState, useCallback, useEffect } from 'react';
import { catalogApi } from '../api/catalog';
import { formatApiError } from '../utils';

/**
 * Универсальный мастер создания серии изделий.
 * Поведение определяется ProductTypeMasterConfig с бэкенда.
 *
 * Шаги:
 *   1 — тип продукции (загружает конфиг)
 *   2 — фиксированные параметры (из config.fixed_axes)
 *   3 — конструктор кода (если has_network или axis_digit в name_positions)
 *   4 — варьируемые оси (если есть heating — мультиселект)
 *   5 — таблица изделий
 *   6 — превью правил
 *   7 — подтверждение и создание
 */
export function useSeriesMaster() {
    const [step, setStep] = useState(1);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    // Шаг 1
    const [productType, setProductType] = useState(null);  // {id, name}
    const [masterConfig, setMasterConfig] = useState(null); // ответ /master-config/
    const [masterConfigs, setMasterConfigs] = useState([]); // список конфигов типа
    const [keyAxes, setKeyAxes] = useState([]); // оси-селекторы и все их значения типа
    const [configLoading, setConfigLoading] = useState(false);

    // Шаг 2 — фиксированные оси: axis_code → {id, value}
    const [fixedValues, setFixedValues] = useState({});

    // Шаг 3 — конструктор кода
    const [positions, setPositions] = useState([]);
    const [axisDigitMaps, setAxisDigitMaps] = useState({});
    // axisDigitMaps: { length: [{digit:"3", valueId:13, valueLabel:"1000"}], design: [...] }

    // Шаг 4 — варьируемые оси с мультиселектом (обычно heating)
    // variesSelections: { heating: [{id, value}], ... }
    const [variesSelections, setVariesSelections] = useState({});

    // Шаг 5 — таблица изделий
    const [items, setItems] = useState([]);

    // Шаг 6 — превью правил
    const [rules, setRules] = useState([]);

    // Результат
    const [result, setResult] = useState(null);
    const [savedTemplateId, setSavedTemplateId] = useState(null);

    // ------------------------------------------------------------------
    // Загрузка конфига при выборе типа продукции
    // ------------------------------------------------------------------

    const resetMasterState = useCallback(() => {
        setMasterConfig(null);
        setFixedValues({});
        setVariesSelections({});
        setItems([]);
        setRules([]);
        setPositions([]);
        setAxisDigitMaps({});
    }, []);

    const applyMasterConfig = useCallback((config) => {
        setMasterConfig(config);

        // Инициализируем positions из name_positions конфига.
        // Для конструктора кода берём только axis_digit позиции.
        const axisDigitPositions = config.name_positions
            .filter(p => p.type === 'axis_digit')
            .map((p, i) => ({
                pos: String(i + 1),
                type: 'axis_digit',
                axis_code: p.axis_code,
                digits: p.digits || 1,
            }));

        // Полные позиции для code_positions (бэкенд)
        const fullPositions = config.name_positions.map((p, i) => ({
            pos: String(i + 1),
            ...p,
        }));
        setPositions(fullPositions);

        // Пустые маппинги для axis_digit осей
        const maps = {};
        for (const p of axisDigitPositions) {
            maps[p.axis_code] = [];
        }
        setAxisDigitMaps(maps);

        // Конфиг с селектором серии сам подставляет своё фиксированное значение:
        // оператор выбрал серию — ось TYPE/серия уже заполнена.
        const prefilled = {};
        if (
            config.key_axis_code
            && config.key_value_id != null
            && (config.fixed_axes || []).includes(config.key_axis_code)
        ) {
            prefilled[config.key_axis_code] = {
                id: config.key_value_id,
                value: config.key_value,
            };
        }
        setFixedValues(prefilled);
    }, []);

    const loadMasterConfigById = useCallback(async (configId) => {
        setConfigLoading(true);
        setError(null);
        try {
            const { ok, data } = await catalogApi.masterConfigDetail(configId);
            if (ok && data.success) {
                applyMasterConfig(data.data);
            } else {
                setError('Конфиг мастера не найден для этого типа продукции');
            }
        } catch (e) {
            setError(e.message);
        } finally {
            setConfigLoading(false);
        }
    }, [applyMasterConfig]);

    const selectMasterConfig = useCallback(async (configId) => {
        resetMasterState();
        setSavedTemplateId(null);
        setResult(null);
        await loadMasterConfigById(configId);
    }, [loadMasterConfigById, resetMasterState]);

    useEffect(() => {
        if (!productType) return;

        setError(null);
        setConfigLoading(true);
        resetMasterState();
        setMasterConfigs([]);
        setKeyAxes([]);
        setSavedTemplateId(null);
        setResult(null);

        const load = async () => {
            // В тестах/старых интеграциях может быть только masterConfig(typeId).
            // В рабочем приложении сначала получаем список конфигов типа.
            if (typeof catalogApi.masterConfigs !== 'function') {
                const { ok, data } = await catalogApi.masterConfig(productType.id);
                if (ok && data.success) {
                    applyMasterConfig(data.data);
                } else {
                    setError('Конфиг мастера не найден для этого типа продукции');
                }
                setConfigLoading(false);
                return;
            }

            const { ok, data } = await catalogApi.masterConfigs(productType.id);
            if (!ok || !data.success) {
                setError('Конфиг мастера не найден для этого типа продукции');
                setConfigLoading(false);
                return;
            }
            const configs = data.data || [];
            setMasterConfigs(configs);
            if (typeof catalogApi.masterConfigKeyAxes === 'function') {
                try {
                    const keyResp = await catalogApi.masterConfigKeyAxes(productType.id);
                    if (keyResp.ok && keyResp.data.success) {
                        setKeyAxes(keyResp.data.data || []);
                    }
                } catch {
                    // Список серий необязателен — мастер работает и без него.
                }
            }
            if (configs.length === 0) {
                setError('Конфиг мастера не найден для этого типа продукции');
                setConfigLoading(false);
            } else if (configs.length === 1) {
                await loadMasterConfigById(configs[0].id);
            } else {
                // Ждём выбора конфига в шаге 1.
                setConfigLoading(false);
            }
        };

        load().catch(e => {
            setError(e.message);
            setConfigLoading(false);
        });
    }, [productType, resetMasterState, applyMasterConfig, loadMasterConfigById]);

    // Генерация items при переходе на шаг 5
    useEffect(() => {
        if (step === 4) {
            // Инициализируем каждую ось независимо
            initAxisDigitMaps();
        }
        if (step === 5) {
            if (items.length === 0) generateItems();
        }
    }, [step]);

    const initAxisDigitMaps = useCallback(() => {
        if (!masterConfig) return;

        const axisDigitPositions = masterConfig.name_positions.filter(
            p => p.type === 'axis_digit'
        );

        setAxisDigitMaps(prev => {
            const maps = { ...prev };

            for (const pos of axisDigitPositions) {
                const isFixed = masterConfig.fixed_axes.includes(pos.axis_code);
                const existing = prev[pos.axis_code] || [];

                if (isFixed) {
                    // Фиксированная ось — одна строка, не трогаем если уже есть цифра
                    const val = fixedValues[pos.axis_code];
                    if (!val) continue;
                    maps[pos.axis_code] = existing.length > 0
                        ? existing  // уже есть — не трогаем
                        : [{ digit: '', valueId: val.id, valueLabel: val.value }];
                } else {
                    // Варьируемая ось — строка на каждое выбранное значение
                    const selected = (variesSelections[pos.axis_code] || [])
                        .slice()
                        .sort((a, b) => {
                            const numA = parseFloat(a.value) || 0;
                            const numB = parseFloat(b.value) || 0;
                            return numA - numB;
                        });

                    // Для каждого выбранного значения — берём существующую строку
                    // или создаём новую с пустой цифрой
                    maps[pos.axis_code] = selected.map(v => {
                        const existingRow = existing.find(r => r.valueId === v.id);
                        return existingRow || { digit: '', valueId: v.id, valueLabel: v.value };
                    });
                }
            }

            return maps;
        });
    }, [masterConfig, fixedValues, variesSelections]);

    // ------------------------------------------------------------------
    // Навигация
    // ------------------------------------------------------------------

    const canNext = useCallback(() => {
        if (!masterConfig) return step === 1 ? !!productType : false;

        if (step === 1) return !!productType && !!masterConfig;

        if (step === 2) {
            // Все fixed_axes должны быть выбраны
            return masterConfig.fixed_axes.every(code => fixedValues[code]?.id);
        }

        if (step === 3) {
            // Варьируемые оси
            return masterConfig.varies_axes.every(code =>
                variesSelections[code]?.length > 0
            );
        }

        if (step === 4) {
            const axisDigitCodes = masterConfig.name_positions
                .filter(p => p.type === 'axis_digit')
                .map(p => p.axis_code);
        
            if (axisDigitCodes.length === 0) return true;
        
            return axisDigitCodes.every(code => {
                const map = axisDigitMaps[code] || [];
                return map.length > 0 && map.every(m =>
                    m.digit !== '' && m.digit !== null && m.digit !== undefined && m.valueId
                );
            });
        }

        if (step === 5) return items.length > 0;
        // Для универсального мастера правила AxisCombinationRule не обязательны:
        // тип может разбираться обычными правилами 1С. Пустой шаг всё равно
        // позволяет создать серию.
        if (step === 6) return true;

        return true;
    }, [step, productType, masterConfig, fixedValues, axisDigitMaps, variesSelections, items, rules]);

    const next = useCallback(() => { setError(null); setStep(s => Math.min(s + 1, 7)); }, []);
    const prev = useCallback(() => { setError(null); setStep(s => Math.max(s - 1, 1)); }, []);

    // ------------------------------------------------------------------
    // Шаг 2: фиксированные оси
    // ------------------------------------------------------------------

    const setFixedValue = useCallback((axisCode, value) => {
        setFixedValues(prev => ({ ...prev, [axisCode]: value }));
    }, []);

    // ------------------------------------------------------------------
    // Шаг 4: варьируемые оси
    // ------------------------------------------------------------------

    const setVariesSelection = useCallback((axisCode, values) => {
        setVariesSelections(prev => ({ ...prev, [axisCode]: values }));
    }, []);

    // ------------------------------------------------------------------
    // Шаг 5: генерация и управление таблицей
    // ------------------------------------------------------------------

    const generateItems = useCallback(() => {
        if (!masterConfig) return;

        const config = masterConfig;
        const seriesValue = fixedValues['series']?.value || '';
        const seriesParts = getSeriesParts(seriesValue, config.series_prefix_len);

        // Получаем все комбинации варьируемых осей
        // varies_axes: ["heating", "length"] → декартово произведение
        const variesAxes = config.varies_axes;
        const combinations = cartesian(
            variesAxes.map(code => variesSelections[code] || [])
        );
        // Характеристики, которые попадут в имя, до ввода показываем
        // плейсхолдером — так же, как мощность.
        const specPlaceholders = {};
        for (const pos of config.name_positions) {
            if (pos.type === 'spec_value' && pos.spec_id !== undefined && pos.spec_id !== null) {
                specPlaceholders[pos.spec_id] = `{spec:${pos.spec_id}}`;
            }
        }

        combinations.sort((a, b) => {
            for (let i = 0; i < variesAxes.length; i++) {
                const valA = a[i]?.value || '';
                const valB = b[i]?.value || '';
                const numA = parseFloat(valA);
                const numB = parseFloat(valB);
                // Если числовые — сортируем по возрастанию
                if (!isNaN(numA) && !isNaN(numB)) {
                    if (numA !== numB) return numA - numB;
                } else {
                    // Строковые — алфавитно
                    if (valA !== valB) return valA.localeCompare(valB);
                }
            }
            return 0;
        });

        const newItems = [];
        let order = 1;

        for (const combo of combinations) {
            // combo: [{id, value}, {id, value}] — по одному значению на каждую варьируемую ось
            const comboMap = {};
            variesAxes.forEach((code, i) => { comboMap[code] = combo[i]; });

            // Определяем нужна ли мощность
            const heatingCode = config.heating_axis_code
                ? comboMap[config.heating_axis_code]?.value
                : null;
            const needsPower = config.has_power &&
                !config.power_not_required_for.includes(heatingCode);

            // Дефолтная цифра сети
            const networkDefault = getDefaultNetwork(heatingCode);

            // varies_values для бэкенда: axis_code → value_id
            const variesValues = {};
            variesAxes.forEach(code => {
                if (comboMap[code]?.id) variesValues[code] = comboMap[code].id;
            });

            // Генерируем название через buildName
            const axisValues = {};
            variesAxes.forEach(code => {
                if (comboMap[code]) axisValues[code] = comboMap[code].value;
            });

            // axis_digits из первой записи маппингов
            const axisDigits = {};
            for (const [code, map] of Object.entries(axisDigitMaps)) {
                if (map[0]) axisDigits[code] = map[0].digit;
            }

            const nameTemplate = buildName({
                config,
                seriesParts,
                networkDigit: '?',
                axisValues: {
                    ...axisValues,
                    ...Object.fromEntries(
                        Object.entries(fixedValues).map(([k, v]) => [k, v?.value])
                    ),
                },
                axisDigits,
                power: needsPower ? '{мощность}' : null,
                specValues: specPlaceholders,
            });

            const item = {
                localId: `${order}-${Date.now()}`,
                variesValues,         // для бэкенда
                comboMap,             // для отображения
                heatingCode,
                networkDigit: networkDefault,
                power: needsPower ? '' : null,
                specValues: {},
                baseName: nameTemplate,
                name: '',
                externalId: generateGuid(),
                sort_order: order,
            };
            item.name = renderItemName(item);
            newItems.push(item);
            order++;
        }

        setItems(newItems);
    }, [masterConfig, fixedValues, variesSelections, axisDigitMaps]);

    const addPowerRow = useCallback((localId) => {
        setItems(prev => {
            const idx = prev.findIndex(i => i.localId === localId);
            if (idx === -1) return prev;
            const source = prev[idx];
            const newItem = {
                ...source,
                localId: `${source.localId}-copy-${Date.now()}`,
                power: '',
                specValues: { ...(source.specValues || {}) },
                name: '',
                externalId: generateGuid(),
                sort_order: source.sort_order + 0.1,
            };
            newItem.name = renderItemName(newItem);
            const next = [...prev];
            next.splice(idx + 1, 0, newItem);
            return next.map((item, i) => ({ ...item, sort_order: i + 1 }));
        });
    }, []);

    const updateItem = useCallback((localId, field, value) => {
        setItems(prev => prev.map(item => {
            if (item.localId !== localId) return item;
            const updated = { ...item, [field]: value };

            if (field === 'power' || field === 'networkDigit') {
                updated.name = renderItemName(updated);
            }

            return updated;
        }));
    }, []);

    const removeItem = useCallback((localId) => {
        setItems(prev => prev.filter(i => i.localId !== localId));
    }, []);

    const updateItemSpec = useCallback((localId, specId, value) => {
        setItems(prev => prev.map(item => {
            if (item.localId !== localId) return item;
            const updated = {
                ...item,
                specValues: {
                    ...(item.specValues || {}),
                    [String(specId)]: value,
                },
            };
            updated.name = renderItemName(updated);
            return updated;
        }));
    }, []);

    // ------------------------------------------------------------------
    // Шаг 6: превью правил
    // ------------------------------------------------------------------

    const loadRules = useCallback(async (templateId) => {
        const { ok, data } = await catalogApi.generateSeriesRules(templateId, true);
        if (ok && data.success) setRules(data.data);
    }, []);

    // ------------------------------------------------------------------
    // Финальное создание
    // ------------------------------------------------------------------

    const buildPayload = useCallback(() => {
        // code_positions: {"1": {...}, ...}
        const codePositions = {};
        for (const p of positions) {
            const { pos, ...entry } = p;
            codePositions[pos] = entry;
        }

        // axis_digit маппинги → length_map, design_map (совместимость с бэкендом)
        const lengthMap = {};
        const designMap = {};
        for (const [code, entries] of Object.entries(axisDigitMaps)) {
            const target = code === 'length' ? lengthMap : designMap;
            for (const e of entries) {
                target[e.digit] = e.valueId;
            }
        }

        // fixed_values: axis_code → value_id
        const fixedValuesPayload = {};
        for (const [code, val] of Object.entries(fixedValues)) {
            if (val?.id) fixedValuesPayload[code] = val.id;
        }

        // items
        const itemsPayload = items
            .filter(i => i.power !== '')
            .map(i => ({
                varies_values: i.variesValues,
                network_digit: i.networkDigit,
                power: i.power !== null ? parseFloat(String(i.power).replace(',', '.')) : null,
                spec_values: Object.fromEntries(
                    Object.entries(i.specValues || {})
                        .map(([key, value]) => [key, String(value ?? '').trim()])
                        .filter(([, value]) => value !== ''),
                ),
                name: i.name,
                external_id: i.externalId,
                sort_order: i.sort_order,
                // Совместимость со старым бэкендом — пока старые поля ещё есть
                heating: i.variesValues?.heating || null,
                length: i.variesValues?.length || null,
            }));

        // Название шаблона из фиксированных значений
        const nameParts = masterConfig?.fixed_axes
            .map(code => fixedValues[code]?.value)
            .filter(Boolean) || [];

        return {
            name: nameParts.join(' '),
            prefix: masterConfig?.prefix || 'КЭВ-',
            product_type: productType?.id,
            master_config: masterConfig?.id || null,
            fixed_values: fixedValuesPayload,
            initAxisDigitMaps,
            // Совместимость со старыми полями SeriesTemplate
            series: fixedValuesPayload['series'] || null,
            design: fixedValuesPayload['design'] || null,
            ip: fixedValuesPayload['ip'] || null,
            code_positions: codePositions,
            length_map: lengthMap,
            design_map: designMap,
            items: itemsPayload,
        };
    }, [positions, axisDigitMaps, fixedValues, items, masterConfig, productType]);

    const submit = useCallback(async () => {
        setSaving(true);
        setError(null);

        try {
            let templateId = savedTemplateId;

            if (!templateId) {
                const payload = buildPayload();
                const { ok, data } = await catalogApi.createSeriesTemplate(payload);
                if (!ok || !data.success) {
                    setError(formatApiError(data.error));
                    setSaving(false);
                    return;
                }
                templateId = data.data.id;
                setSavedTemplateId(templateId);
                await loadRules(templateId);
            }

            const { ok: ok2, data: data2 } = await catalogApi.createSeriesProducts(templateId);
            if (!ok2 || !data2.success) {
                setError(data2.error || 'Ошибка создания изделий');
                setSaving(false);
                return;
            }

            setResult(data2.data);
            setStep(7);
        } catch (e) {
            setError(e.message);
        }

        setSaving(false);
    }, [buildPayload, savedTemplateId, loadRules]);

    return {
        step, next, prev, canNext, error, saving,
        productType, setProductType,
        masterConfig, configLoading,
        masterConfigs, keyAxes, selectMasterConfig,
        fixedValues, setFixedValue,
        positions, setPositions,
        axisDigitMaps, setAxisDigitMaps,
        variesSelections, setVariesSelection,
        items, generateItems, addPowerRow, updateItem, updateItemSpec, removeItem,
        rules, setRules, loadRules,
        result, savedTemplateId, setSavedTemplateId,
        submit, buildPayload,
    };
}

// ------------------------------------------------------------------
// Утилиты
// ------------------------------------------------------------------

function generateGuid() {
    return 'GUID-' + Math.random().toString(36).substr(2, 12).toUpperCase();
}

function getDefaultNetwork(heatingCode) {
    if (!heatingCode) return '0';
    return (heatingCode === 'W' || heatingCode === 'A') ? '1' : '0';
}

/**
 * Декартово произведение массивов.
 * cartesian([[1,2],[3,4]]) → [[1,3],[1,4],[2,3],[2,4]]
 */
function cartesian(arrays) {
    if (arrays.length === 0) return [[]];
    return arrays.reduce((acc, arr) =>
        acc.flatMap(combo => arr.map(val => [...combo, val])),
        [[]]
    );
}

/**
 * Разбить значение серии на части по series_prefix_len.
 * getSeriesParts('TW', 1) → {prefix:'T', suffix:'W', number:'', full:'TW'}
 * getSeriesParts('200', 0) → {prefix:'', suffix:'', number:'200', full:'200'}
 */
function getSeriesParts(seriesValue, prefixLen) {
    if (!prefixLen) {
        return { prefix: '', suffix: '', number: seriesValue, full: seriesValue };
    }
    return {
        prefix: seriesValue.slice(0, prefixLen),
        suffix: seriesValue.slice(prefixLen),
        number: '',
        full: seriesValue,
    };
}

function formatPowerLabel(value) {
    if (value === '' || value === null || value === undefined) return '';
    const numeric = parseFloat(String(value).replace(',', '.'));
    if (Number.isNaN(numeric)) return String(value);
    return numeric % 1 === 0 ? String(numeric) : String(numeric).replace('.', ',');
}

/** Значение оси/характеристики → текст одного сегмента имени. */
function formatTokenValue(rawValue, pos) {
    let val = rawValue === null || rawValue === undefined ? '' : String(rawValue);
    if (!val || (pos.skip_values || []).includes(val)) return '';
    if (pos.value_map && Object.prototype.hasOwnProperty.call(pos.value_map, val)) {
        const mapped = pos.value_map[val];
        val = mapped === null || mapped === undefined ? '' : String(mapped);
        if (!val) return '';
    }
    if (pos.separator) {
        const parts = val.split(pos.separator);
        const index = Number.parseInt(pos.part ?? 0, 10) || 0;
        val = parts[index] ?? '';
        if (!val) return '';
    }
    return `${pos.prefix || ''}${val}${pos.suffix || ''}`;
}

/**
 * Подставить в шаблон имени текущие мощность, сеть и характеристики изделия.
 * Шаблон (baseName) хранит плейсхолдеры {мощность}, ? и {spec:<id>}.
 */
function renderItemName(item) {
    let name = String(item.baseName || '');
    name = name.replace(/\?/g, String(item.networkDigit ?? ''));
    if (item.power !== null && item.power !== undefined && item.power !== '') {
        name = name.replace(/\{мощность\}/g, formatPowerLabel(item.power));
    }
    const specValues = item.specValues || {};
    name = name.replace(/\{spec:([^}]+)\}/g, (match, specId) => {
        const value = specValues[specId] ?? specValues[String(specId)];
        return value === null || value === undefined || value === ''
            ? match
            : String(value);
    });
    return name;
}

/**
 * Построить имя изделия из name_positions конфига.
 * Аналог Python NameBuilder.build() — для превью на фронте.
 */
function buildName({ config, seriesParts, networkDigit, axisValues, axisDigits, power, specValues = {} }) {
    const segments = [config.prefix];

    for (const pos of config.name_positions) {
        switch (pos.type) {
            case 'power':
                segments.push(power !== null && power !== undefined ? String(power) : '');
                break;
            case 'literal':
                segments.push(pos.value || '');
                break;
            case 'series_part':
                segments.push(seriesParts[pos.part] || '');
                break;
            case 'series_digit':
                segments.push(seriesParts.number?.[0] || '');
                break;
            case 'network':
                segments.push(networkDigit || '?');
                break;
            case 'axis_value':
                segments.push(formatTokenValue(axisValues[pos.axis_code], pos));
                break;
            case 'spec_value': {
                const raw = specValues[pos.spec_id] ?? specValues[String(pos.spec_id)] ?? '';
                segments.push(formatTokenValue(raw, pos));
                break;
            }
            case 'axis_digit':
                segments.push(axisDigits[pos.axis_code] || '');
                break;
            default:
                break;
        }
    }

    return segments.join('');
}
