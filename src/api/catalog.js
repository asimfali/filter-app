import { apiFetch } from './auth';

const BASE = '/api/v1/catalog';

export const catalogApi = {

    // ── Типы продукции ────────────────────────────────────────────────────

    async productTypes() {
        const res = await fetch(`${BASE}/product-types/`);
        return { ok: res.ok, data: await res.json() };
    },

    async configuration(productTypeId) {
        const res = await fetch(`${BASE}/product-types/${productTypeId}/configuration/`);
        return { ok: res.ok, data: await res.json() };
    },

    async filteredConfiguration(productTypeId, valueIds = [], allAxes = false, realProducts = false, realEdges = false, facets = false) {
        const params = new URLSearchParams();
        if (valueIds.length) params.set('value_ids', valueIds.join(','));
        if (allAxes) params.set('tag_axes', 'all');
        if (realProducts) params.set('real_products', 'true');
        if (realEdges) params.set('real_edges', 'true');
        if (facets) params.set('facets', 'true');   // facet_products вместо product_paths
        const q = params.toString() ? `?${params}` : '';
        const res = await fetch(`${BASE}/product-types/${productTypeId}/filtered-configuration/${q}`);
        return { ok: res.ok, data: await res.json() };
    },

    // ── Товары ────────────────────────────────────────────────────────────

    async searchProducts(q, { productTypeId, limit = 15, regex = false, noParams = false } = {}) {
        const params = new URLSearchParams({ limit });
        if (q) params.set('q', q);
        if (productTypeId) params.set('product_type', productTypeId);
        if (regex) params.set('regex', 'true');
        if (noParams) params.set('no_params', 'true');

        const res = await apiFetch(`${BASE}/products/search/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    // ── Структурные операции с цепочкой осей типа ─────────────────────────
    // ok/status/data — data в конверте {success, data|error}

    async chainAnalyze(typeId, includeProducts = false) {
        const res = await apiFetch(`${BASE}/product-types/${typeId}/chain/analyze/${includeProducts ? '?include_products=1' : ''}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async chainSummary() {
        const res = await apiFetch(`${BASE}/product-types/chain-summary/`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // body: {op, axis_id, after_axis_id, assign, extra_edges, skip_edges}
    async chainPlan(typeId, body) {
        const res = await apiFetch(`${BASE}/product-types/${typeId}/chain/plan/`, {
            method: 'POST', body: JSON.stringify(body),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // body — как у plan + plan_hash (+ confirm_losses)
    async chainApply(typeId, body) {
        const res = await apiFetch(`${BASE}/product-types/${typeId}/chain/apply/`, {
            method: 'POST', body: JSON.stringify(body),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async chainOperations(typeId) {
        const res = await apiFetch(`${BASE}/chain-operations/?product_type=${typeId}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async chainUndo(operationId) {
        const res = await apiFetch(`${BASE}/chain-operations/${operationId}/undo/`, { method: 'POST' });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // Пересвязь собственной оси типа: без target_axis_id — «сделать общей», иначе влить в общую.
    // body: {target_axis_id?, value_map?, delete_source}
    async axisRebindPlan(axisId, body) {
        const res = await apiFetch(`${BASE}/parameter-axes/${axisId}/rebind/plan/`, {
            method: 'POST', body: JSON.stringify(body),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // body — как у plan + plan_hash
    async axisRebindApply(axisId, body) {
        const res = await apiFetch(`${BASE}/parameter-axes/${axisId}/rebind/apply/`, {
            method: 'POST', body: JSON.stringify(body),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async detachChain(productIds, chainValueIds) {
        const res = await apiFetch(`${BASE}/products/detach-chain/`, {
            method: 'POST',
            body: JSON.stringify({
                product_ids: productIds,
                chain_value_ids: chainValueIds,
            }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async filterCount(filters) {
        const res = await apiFetch(`${BASE}/products/filter-count/`, {
            method: 'POST',
            body: JSON.stringify({ filters }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async filterByAnchor(valueIds) {
        const res = await apiFetch(`${BASE}/products/filter-by-anchor/`, {
            method: 'POST',
            body: JSON.stringify({ value_ids: valueIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async filterByChain(productTypeId, chainValueIds, partial = false, parentsOnly = false) {
        const res = await apiFetch(`${BASE}/products/filter-by-chain/`, {
            method: 'POST',
            body: JSON.stringify({
                product_type_id: productTypeId,
                chain_value_ids: chainValueIds,
                partial,
                parents_only: parentsOnly,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async byIds(ids, search = '') {
        const res = await apiFetch(`${BASE}/products/by-ids/`, {
            method: 'POST',
            body: JSON.stringify({ ids, search }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async attachByIds(productIds, valueId) {
        const res = await apiFetch(`${BASE}/products/attach-by-ids/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds, value_id: valueId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async bulkAttachParameter(filters, axisId, valueId) {
        const res = await apiFetch(`${BASE}/products/bulk-attach-parameter/`, {
            method: 'POST',
            body: JSON.stringify({ filters, axis_id: axisId, value_id: valueId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async bulkDetachParameter(filters, axisId) {
        const res = await apiFetch(`${BASE}/products/bulk-detach-parameter/`, {
            method: 'POST',
            body: JSON.stringify({ filters, axis_id: axisId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async currentParameters(filters, axisId) {
        const res = await apiFetch(`${BASE}/products/current-parameters/`, {
            method: 'POST',
            body: JSON.stringify({ filters, axis_id: axisId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // Режим по товарам: {by_product: {pid: {axisId: valueId|null}}, parent_ok: {pid: {axisId: bool}}}
    async currentValuesByProduct(productIds, axisIds) {
        const res = await apiFetch(`${BASE}/products/current-parameters/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds, axis_ids: axisIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async specsBulk(productIds) {
        const res = await apiFetch(`${BASE}/products/specs-bulk/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async specsBulkSave(productTypeId, changes) {
        const res = await apiFetch(`${BASE}/products/specs-bulk-save/`, {
            method: 'POST',
            body: JSON.stringify({ product_type_id: productTypeId, changes }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Наборы характеристик (SpecSet) ───────────────────────────────────

    async specDefinitions(productTypeId) {
        const res = await apiFetch(`${BASE}/spec-definitions/?product_type=${productTypeId}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async specSets(productTypeId) {
        const res = await apiFetch(`${BASE}/spec-sets/?product_type=${productTypeId}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async specSetCreate(payload) {
        const res = await apiFetch(`${BASE}/spec-sets/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async specSetUpdate(id, payload) {
        const res = await apiFetch(`${BASE}/spec-sets/${id}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async specSetRemove(id) {
        const res = await apiFetch(`${BASE}/spec-sets/${id}/`, { method: 'DELETE' });
        return { ok: res.ok, status: res.status, data: res.status === 204 ? null : await res.json() };
    },

    async previewBulk(productIds, stageId = null) {
        const res = await apiFetch(`${BASE}/products/preview-bulk/`, {
            method: 'POST',
            body: JSON.stringify({
                product_ids: productIds,
                ...(stageId && { stage_id: stageId }),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Параметры ─────────────────────────────────────────────────────────

    async parameterValues(axisId) {
        const res = await apiFetch(`${BASE}/parameter-values/?axis=${axisId}&is_active=true`);
        return { ok: res.ok, data: await res.json() };
    },

    async connectValues(fromValueId, toValueId, productTypeId = null) {
        const res = await apiFetch(`${BASE}/parameter-connections/connect-values/`, {
            method: 'POST',
            body: JSON.stringify({
                from_value_id: fromValueId,
                to_value_id: toValueId,
                ...(productTypeId && { product_type_id: productTypeId }),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async disconnectValues(fromValueId, toValueId) {
        const res = await apiFetch(`${BASE}/parameter-connections/disconnect-values/`, {
            method: 'POST',
            body: JSON.stringify({ from_value_id: fromValueId, to_value_id: toValueId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async attachByIdsBulk(productIds, valueIds) {
        const res = await apiFetch(`${BASE}/products/attach-by-ids-bulk/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds, value_ids: valueIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },
    async bulkConnect(connections, productTypeId = null) {
        const res = await apiFetch(`${BASE}/parameter-connections/bulk-connect/`, {
            method: 'POST',
            body: JSON.stringify({
                connections,
                ...(productTypeId && { product_type_id: productTypeId }),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async taskStatus(taskId) {
        const res = await apiFetch(`${BASE}/products/task-status/${taskId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    // Юридически значимая запись GTIN в типовой регистр «Штрихкоды номенклатуры» в 1С
    // (источник для Контур.Маркировки/Честного знака) — только явно по кнопке, не автоматом.
    // Статус — тот же taskStatus() выше.
    async pushGtinTo1C(productIds) {
        const res = await apiFetch(`${BASE}/products/push-gtin-to-1c/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // Коды ТНВЭД/ОКПД2: список с фильтрами (codes, onec_folder, onec_hierarchy, search, product_type —
    // без пагинации, всегда ставить фильтр), группы 1С, пакетная запись в tmdata и в 1С (dry_run → запись).
    // Запись в 1С — юр. значимая, только явно по кнопке; статус — taskStatus() выше.
    async listProducts(params = {}) {
        const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
        const res = await apiFetch(`${BASE}/products/?${qs}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async onecGroups(productTypeId = null) {
        const q = productTypeId ? `?product_type=${productTypeId}` : '';
        const res = await apiFetch(`${BASE}/products/onec-groups/${q}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async setCodes(payload) {
        const res = await apiFetch(`${BASE}/products/set-codes/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async pushCodesTo1C(productIds, dryRun) {
        const res = await apiFetch(`${BASE}/products/push-codes-to-1c/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds, dry_run: dryRun }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // Карточки Национального каталога (только просмотр). readiness — дешёвая проверка без обращения к НК
    // (до 300 id за запрос); nkCard с compare=true тратит 1 запрос из суточного лимита НК — только по кнопке.
    async nkReadiness(productIds) {
        const res = await apiFetch(`${BASE}/products/nk-readiness/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async nkCard(productId, compare = false) {
        const res = await apiFetch(`${BASE}/products/${productId}/nk-card/${compare ? '?compare=1' : ''}`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // Серии
    async getSeriesTemplates(productTypeId = null) {
        const q = productTypeId ? `?product_type=${productTypeId}` : '';
        const res = await apiFetch(`${BASE}/series-templates/${q}`);
        return { ok: res.ok, data: await res.json() };
    },

    async getSeriesTemplate(id) {
        const res = await apiFetch(`${BASE}/series-templates/${id}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async createSeriesTemplate(payload) {
        const res = await apiFetch(`${BASE}/series-templates/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async generateSeriesRules(templateId, validate = false) {
        const res = await apiFetch(`${BASE}/series-templates/${templateId}/generate-rules/`, {
            method: 'POST',
            body: JSON.stringify({ validate }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async createSeriesProducts(templateId) {
        const res = await apiFetch(`${BASE}/series-templates/${templateId}/create-products/`, {
            method: 'POST',
            body: JSON.stringify({}),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async addSeriesItem(templateId, item) {
        const res = await apiFetch(`${BASE}/series-templates/${templateId}/items/`, {
            method: 'POST',
            body: JSON.stringify(item),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async parameterAxes(productTypeId = null, includeShared = false) {
        const params = new URLSearchParams();
        if (productTypeId) params.set('product_type', productTypeId);
        if (productTypeId && includeShared) params.set('include_shared', '1');
        const q = params.toString() ? `?${params}` : '';
        const res = await apiFetch(`${BASE}/parameter-axes/${q}`);
        return { ok: res.ok, data: await res.json() };
    },

    async powerValues() {
        const res = await apiFetch(`${BASE}/power-values/`);
        return { ok: res.ok, data: await res.json() };
    },

    async masterConfig(productTypeId) {
        const res = await apiFetch(`${BASE}/master-config/${productTypeId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async masterConfigs(productTypeId) {
        const params = new URLSearchParams({ product_type: productTypeId });
        const res = await apiFetch(`${BASE}/master-configs/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async masterConfigDetail(configId) {
        const res = await apiFetch(`${BASE}/master-configs/${configId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async masterConfigKeyAxes(productTypeId) {
        const params = new URLSearchParams({ product_type: productTypeId });
        const res = await apiFetch(`${BASE}/master-config-key-axes/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    // axisId — одна ось или массив осей (axis_ids, одним запросом)
    async detachAxisFromProducts(productIds, axisId) {
        const res = await apiFetch(`${BASE}/products/detach-axis-from-products/`, {
            method: 'POST',
            body: JSON.stringify({
                product_ids: productIds,
                ...(Array.isArray(axisId) ? { axis_ids: axisId } : { axis_id: axisId }),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Варианты (группировка исполнений) ────────────────────────────────

    async variantFreeProducts({ q = '', productTypeId = null, page = 1, parentName = '', parentTypeId = '', parentId = null } = {}) {
        const params = new URLSearchParams({ page });
        if (q) params.set('q', q);
        if (productTypeId) params.set('product_type', productTypeId);
        if (parentName) params.set('parent_name', parentName);
        if (parentTypeId) params.set('parent_type_id', parentTypeId);
        if (parentId) params.set('parent_id', parentId);
        const res = await apiFetch(`${BASE}/variants/free/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async variantParents({ q = '', productTypeId = null, page = 1, withVariants = false, parentId = null, problematic = false } = {}) {
        const params = new URLSearchParams({ page });
        if (q) params.set('q', q);
        if (productTypeId) params.set('product_type', productTypeId);
        if (withVariants) params.set('with_variants', 'true');
        if (parentId) params.set('parent_id', parentId);
        if (problematic) params.set('problematic', 'true');
        const res = await apiFetch(`${BASE}/variants/parents/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async variantFillExternalNames(productTypeId) {
        const res = await apiFetch(`${BASE}/variants/fill-external-names/`, {
            method: 'POST',
            body: JSON.stringify({ product_type_id: productTypeId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async variantLink(productIds, parentId, externalName = null) {
        const res = await apiFetch(`${BASE}/variants/link/`, {
            method: 'POST',
            body: JSON.stringify({
                action: 'link',
                product_ids: productIds,
                parent_id: parentId,
                ...(externalName !== null && { external_name: externalName }),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async variantUnlink(productIds) {
        const res = await apiFetch(`${BASE}/variants/link/`, {
            method: 'POST',
            body: JSON.stringify({
                action: 'unlink',
                product_ids: productIds,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async variantSetExternalName(parentId, externalName) {
        const res = await apiFetch(`${BASE}/variants/link/`, {
            method: 'POST',
            body: JSON.stringify({
                action: 'set_external_name',
                product_ids: [],
                parent_id: parentId,
                external_name: externalName,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async variantRules() {
        const res = await apiFetch(`${BASE}/variant-rules/`);
        return { ok: res.ok, data: await res.json() };
    },

    async findOrphanProducts(referenceValueId) {
        const res = await apiFetch(`${BASE}/products/find-orphan-products/`, {
            method: 'POST',
            body: JSON.stringify({ reference_value_id: referenceValueId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Лендинги дизайна (ParameterValueLanding) ─────────────────────────────

    async designLandings() {
        const res = await apiFetch(`${BASE}/parameter-value-landings/`);
        return { ok: res.ok, data: await res.json() };
    },

    async designLandingsForValue(valueId) {
        const res = await apiFetch(`${BASE}/parameter-value-landings/?values=${valueId}`);
        return { ok: res.ok, data: await res.json() };
    },

    async createDesignLanding(payload) {
        const res = await apiFetch(`${BASE}/parameter-value-landings/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async updateDesignLanding(id, payload) {
        const res = await apiFetch(`${BASE}/parameter-value-landings/${id}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteDesignLanding(id) {
        const res = await apiFetch(`${BASE}/parameter-value-landings/${id}/`, { method: 'DELETE' });
        return { ok: res.ok };
    },
};

if (typeof window !== 'undefined') {
    window.catalogApi = catalogApi;
}
