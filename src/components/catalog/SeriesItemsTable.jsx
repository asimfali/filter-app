import React, { useEffect, useState } from 'react';
import SmartSelect from '../common/SmartSelect';

// Цвета для значений оси heating
const HEATING_COLORS = {
    E: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    W: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    A: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    G: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
};

const cellCls = `w-full text-xs rounded border border-gray-200
    dark:border-gray-700 bg-white dark:bg-neutral-900
    text-gray-900 dark:text-white px-2 py-1
    focus:outline-none focus:border-blue-500`;
const headerCls = 'text-[11px] leading-tight text-gray-400 min-w-0 break-words';

export default function SeriesItemsTable({
    items, masterConfig, onAddPower, onUpdate, onUpdateSpec, onRemove,
}) {
    const [activeLocalId, setActiveLocalId] = useState(null);

    if (!items.length) {
        return (
            <p className="text-sm text-gray-400 text-center py-8">
                Нет изделий — вернитесь назад и выберите значения
            </p>
        );
    }

    const variesAxes = masterConfig?.varies_axes || [];
    const heatingAxisCode = masterConfig?.heating_axis_code || 'heating';
    const powerNotRequired = masterConfig?.power_not_required_for || [];
    const hasNetwork = masterConfig?.has_network ?? true;
    const hasPower = masterConfig?.has_power ?? true;
    const itemSpecs = masterConfig?.item_specs || [];

    const gridStyle = buildGridStyle(variesAxes, hasNetwork, hasPower, itemSpecs);

    const readyCount = items.filter(item => {
        const heatingVal = item.comboMap?.[heatingAxisCode]?.value;
        const needsPower = hasPower && !powerNotRequired.includes(heatingVal);
        return !needsPower || item.power;
    }).length;

    const hasEmpty = items.some(item => {
        const heatingVal = item.comboMap?.[heatingAxisCode]?.value;
        return hasPower && !powerNotRequired.includes(heatingVal) && !item.power;
    });

    return (
        <div className="space-y-1 overflow-x-auto pb-1">
            {/* Шапка */}
            <div style={gridStyle} className="px-3 py-1 items-end">
                {variesAxes.map(code => (
                    <span
                        key={code}
                        className={headerCls}
                        title={masterConfig?.axes?.[code]?.name || code}
                    >
                        {masterConfig?.axes?.[code]?.name || code}
                    </span>
                ))}
                {hasNetwork && <span className={headerCls}>Сеть</span>}
                {hasPower && <span className={headerCls}>Мощность, кВт</span>}
                {itemSpecs.map(spec => (
                    <span
                        key={spec.id}
                        className={headerCls}
                        title={spec.name}
                    >
                        {spec.name}{spec.unit ? `, ${spec.unit}` : ''}
                    </span>
                ))}
                <span className={headerCls}>Название</span>
                <span />
            </div>

            {items.map(item => {
                const heatingVal = item.comboMap?.[heatingAxisCode]?.value;
                const needsPower = hasPower && !powerNotRequired.includes(heatingVal);
                const isEmpty = needsPower && !item.power;

                return (
                    <div
                        key={item.localId}
                        style={gridStyle}
                        className={`px-3 py-2 rounded-lg items-center
                                ${isEmpty
                                ? 'bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800'
                                : 'bg-neutral-50 dark:bg-neutral-800'
                            }`}
                    >
                        {/* Варьируемые оси */}
                        {variesAxes.map(code => {
                            const val = item.comboMap?.[code];
                            const isHeating = code === heatingAxisCode;
                            return (
                                <span key={code}
                                    className={`text-xs truncate self-center
                                            ${isHeating
                                            ? `font-medium px-1.5 py-0.5 rounded text-center
                                                   ${HEATING_COLORS[val?.value] || 'bg-gray-100 text-gray-700'}`
                                            : 'text-gray-700 dark:text-gray-300'
                                        }`}>
                                    {val?.value || '—'}
                                </span>
                            );
                        })}

                        {/* Сеть */}
                        {hasNetwork && (
                            <input
                                value={item.networkDigit ?? '0'}
                                onChange={e => onUpdate(item.localId, 'networkDigit', e.target.value)}
                                maxLength={1}
                                className={`${cellCls} text-center self-center`}
                            />
                        )}

                        {/* Мощность */}
                        {hasPower && (
                            needsPower ? (
                                <div className="flex items-center gap-1 self-center">
                                    <SmartSelect
                                        endpoint="/api/v1/catalog/power-values/"
                                        placeholder="кВт..."
                                        nameKey="name"
                                        minChars={1}
                                        allowCreate
                                        createEndpoint="/api/v1/catalog/power-values/"
                                        createPayload={(q) => ({ name: q })}
                                         value={item.power
                                             ? { id: item.power, name: `${String(item.power).replace('.', ',')} кВт` }
                                             : null}
                                        onSelect={v => onUpdate(item.localId, 'power', v.value)}
                                        onClear={() => onUpdate(item.localId, 'power', '')}
                                        className="flex-1 min-w-0"
                                    />
                                    <button
                                        onClick={() => onAddPower(item.localId)}
                                        title="Добавить изделие с другой мощностью"
                                        className="text-blue-500 hover:text-blue-600 text-base
                                                       leading-none shrink-0">
                                        +
                                    </button>
                                </div>
                            ) : (
                                <span className="text-xs text-gray-400 text-center self-center">—</span>
                            )
                        )}

                        {/* Характеристики исполнения (например, тип двигателя) */}
                        {itemSpecs.map(spec => (
                            <input
                                key={spec.id}
                                value={item.specValues?.[String(spec.id)] || ''}
                                onChange={e => onUpdateSpec?.(item.localId, spec.id, e.target.value)}
                                placeholder={spec.name}
                                title={spec.name}
                                className={cellCls}
                            />
                        ))}

                        {/* Название */}
                        <input
                            value={item.name}
                            onChange={e => onUpdate(item.localId, 'name', e.target.value)}
                            className={`${cellCls} self-center`}
                        />

                        {/* Удалить */}
                        <button
                            onClick={() => onRemove(item.localId)}
                            className="text-red-400 hover:text-red-600 text-xs
                                           transition-colors self-center">
                            ✕
                        </button>
                    </div>
                );
            })}

            <div className="text-xs text-gray-400 px-3 pt-1">
                Итого: {readyCount} изделий
                {hasEmpty && (
                    <span className="text-amber-500 ml-2">· есть незаполненные мощности</span>
                )}
            </div>
        </div>
    );
}

function buildGridStyle(variesAxes, hasNetwork, hasPower, itemSpecs = []) {
    const columns = [
        ...variesAxes.map(() => ({ width: 92, track: 'minmax(92px, 1fr)' })),
        hasNetwork ? { width: 56, track: '56px' } : null,
        hasPower ? { width: 160, track: '160px' } : null,
        ...itemSpecs.map(() => ({ width: 120, track: 'minmax(120px, 1fr)' })),
        { width: 180, track: 'minmax(180px, 2.2fr)' },    // name
        { width: 28, track: '28px' },   // delete
    ].filter(Boolean);
    const gap = 6;
    const minWidth = columns.reduce((sum, col) => sum + col.width, 0)
        + gap * (columns.length - 1)
        + 24;    // px-3 слева и справа

    return {
        display: 'grid',
        gridTemplateColumns: columns.map(col => col.track).join(' '),
        gap: `${gap}px`,
        minWidth: `${minWidth}px`,
        alignItems: 'center',
    };
}
