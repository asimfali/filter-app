import { useState } from 'react';
import { externalApi } from '../../api/external';
import { gs1Error } from '../../utils/gs1';

// Массовый разбор предложенных совпадений ГС1 (вкладка «Предложено», external.gs1_resolve):
// assign — назначить единственного предложенного кандидата, ignore — игнорировать запись.
// Ошибки по отдельным строкам возвращаются в data.errors, не прерывая остальные.
export default function Gs1BulkResolvePanel({ ids, onDone }) {
    const [busyAction, setBusyAction] = useState(null);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null); // {action, applied, errors}

    const run = async (action) => {
        if (!ids.length || busyAction) return;
        setBusyAction(action);
        setError('');
        setResult(null);
        try {
            const { ok, data, status } = await externalApi.bulkResolveGs1Items(ids, action);
            if (ok && data?.success) {
                const body = data.data || {};
                setResult({
                    action,
                    applied: body.applied ?? 0,
                    errors: body.errors || [],
                });
                onDone?.(body);
            } else {
                setError(gs1Error(data, status));
            }
        } catch {
            setError('Не удалось выполнить массовое действие');
        } finally {
            setBusyAction(null);
        }
    };

    const disabled = Boolean(busyAction) || ids.length === 0;

    return (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-sm font-medium text-gray-900 dark:text-white">Массовый разбор предложенных</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        «Назначить» сработает для записей с единственным предложенным товаром;
                        об остальных будет сообщено в списке ошибок.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        onClick={() => run('assign')}
                        disabled={disabled}
                        className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white
                                   disabled:opacity-50 transition-colors">
                        {busyAction === 'assign' ? 'Назначение…' : `Назначить выбранные (${ids.length})`}
                    </button>
                    <button
                        onClick={() => run('ignore')}
                        disabled={disabled}
                        className="px-4 py-2 text-sm rounded-lg bg-neutral-500 hover:bg-neutral-600 text-white
                                   disabled:opacity-50 transition-colors">
                        {busyAction === 'ignore' ? 'Игнорирование…' : `Игнорировать выбранные (${ids.length})`}
                    </button>
                </div>
            </div>

            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

            {result && (
                <div className="text-xs space-y-1.5 border-t border-gray-100 dark:border-gray-800 pt-3">
                    <p className="text-gray-700 dark:text-gray-300">
                        {result.action === 'assign' ? 'Назначено' : 'Игнорировано'}: {result.applied}
                        {result.errors.length > 0 && `, ошибок: ${result.errors.length}`}.
                    </p>
                    {result.errors.length > 0 && (
                        <ul className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
                            {result.errors.map((e, i) => (
                                <li key={e.id ?? i} className="px-2.5 py-1.5 flex items-start justify-between gap-3">
                                    <span className="font-mono text-gray-700 dark:text-gray-300">
                                        {e.gtin || `#${e.id}`}
                                    </span>
                                    <span className="text-right text-gray-500 dark:text-gray-400">
                                        {e.message}{e.code && ` (${e.code})`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}
