import { useState } from 'react';
import Modal from '../common/Modal';

const TYPE_LABEL = { axis: 'Параметр', spec: 'Характеристика', docs: 'Документы' };
const TYPE_COLOR = {
    axis: 'text-blue-500 dark:text-blue-400',
    spec: 'text-gray-500 dark:text-gray-400',
    docs: 'text-emerald-600 dark:text-emerald-400',
};

export default function ColumnSettingsModal({ columns, onToggle, onReorder, onClose }) {
    const [dragging, setDragging] = useState(null); // индекс в исходном columns
    const [search, setSearch] = useState('');

    const handleDragStart = (i) => setDragging(i);
    const handleDragOver = (e, i) => {
        e.preventDefault();
        if (dragging === null || dragging === i) return;
        onReorder(dragging, i);
        setDragging(i);
    };

    const query = search.trim().toLowerCase();
    const visible = columns
        .map((col, index) => ({ col, index }))
        .filter(({ col }) => !query
            || `${col.label || ''} ${col.name || ''}`.toLowerCase().includes(query));

    const hasGroups = columns.some(c => c.group);
    let sections = [{ key: 'all', title: null, items: visible }];
    if (hasGroups && visible.length) {
        const map = new Map();
        visible.forEach(item => {
            const { col } = item;
            const key = col.group
                ? `group:${col.group.id ?? col.group.name}`
                : `type:${col.type}`;
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    title: col.group
                        ? col.group.name
                        : (col.type === 'spec' ? 'Без группы' : TYPE_LABEL[col.type] || 'Прочее'),
                    sort: col.group ? (col.group.sort_order ?? 0) : 100000,
                    items: [],
                });
            }
            map.get(key).items.push(item);
        });
        sections = [...map.values()].sort((a, b) =>
            a.sort !== b.sort ? a.sort - b.sort : String(a.title).localeCompare(String(b.title)));
    }

    return (
        <Modal title="Настройка колонок" onClose={onClose} maxWidth="xs" scrollBody closeOnBackdropClick
            footer={
                <button onClick={onClose}
                    className="w-full text-xs text-gray-400 hover:text-gray-600
                               dark:hover:text-gray-300 transition-colors">
                    Готово
                </button>
            }>
                <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Поиск колонок..."
                    aria-label="Поиск колонок"
                    className="w-full mb-2 px-3 py-1.5 text-xs rounded-lg border
                               border-gray-200 dark:border-gray-700
                               bg-white dark:bg-neutral-800 text-gray-900 dark:text-white
                               focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {!visible.length && (
                    <div className="px-3 py-4 text-xs text-gray-400 text-center">
                        Ничего не найдено
                    </div>
                )}
                <div className="space-y-0.5">
                    {sections.map(section => (
                        <div key={section.key}>
                            {section.title && (
                                <div className="px-3 pt-3 pb-1 text-[10px] font-medium uppercase tracking-wide
                                                text-gray-400 dark:text-gray-500">
                                    {section.title}
                                </div>
                            )}
                            {section.items.map(({ col, index: i }) => (
                                <div
                                    key={col.type + ':' + col.id}
                                    draggable
                                    onDragStart={() => handleDragStart(i)}
                                    onDragOver={e => handleDragOver(e, i)}
                                    onDragEnd={() => setDragging(null)}
                                    className={`flex items-center gap-3 px-3 py-2 rounded-lg
                                        cursor-grab select-none transition-colors
                                        ${dragging === i
                                            ? 'bg-blue-50 dark:bg-blue-900/20'
                                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'
                                        }`}
                                >
                                    {/* Drag handle */}
                                    <span className="text-gray-300 dark:text-gray-600 text-xs">⠿</span>

                                    {/* Toggle */}
                                    <button
                                        onClick={() => onToggle(col.type, col.id)}
                                        className={`w-8 h-4 rounded-full transition-colors shrink-0
                                            ${col.visible
                                                ? 'bg-blue-500'
                                                : 'bg-gray-200 dark:bg-gray-700'
                                            }`}
                                    >
                                        <span className={`block w-3 h-3 rounded-full bg-white
                                            shadow transition-transform mx-0.5
                                            ${col.visible ? 'translate-x-4' : 'translate-x-0'}`} />
                                    </button>

                                    {/* Label */}
                                    <div className="min-w-0 flex-1">
                                        <div className={`text-xs font-medium truncate
                                            ${col.visible
                                                ? 'text-gray-900 dark:text-white'
                                                : 'text-gray-400 dark:text-gray-500'
                                            }`}>
                                            {col.label}
                                        </div>
                                        <div className={`text-[10px] ${TYPE_COLOR[col.type]}`}>
                                            {TYPE_LABEL[col.type]}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
        </Modal>
    );
}
