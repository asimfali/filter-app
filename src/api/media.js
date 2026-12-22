import { apiFetch, tokenStorage } from './auth';

const BASE = '/api/v1/media';

export const mediaApi = {

    // ── Документы ────────────────────────────────────────────────────────

    async getDocuments(q = '') {
        const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
        const res = await apiFetch(`${BASE}/documents/${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async getFormData() {
        const res = await apiFetch(`${BASE}/form-data/`);
        return { ok: res.ok, data: await res.json() };
    },

    async uploadDocument(docTypeId, externalId, file, name = '', docNumber = '', categoryId = null) {
        const fd = new FormData();
        fd.append('doc_type_id', docTypeId);
        fd.append('external_id', externalId);
        fd.append('file', file);
        if (file.lastModified) fd.append('last_modified', String(file.lastModified));
        if (name) fd.append('name', name);
        if (docNumber) fd.append('doc_number', docNumber);
        // Тип с upload_mode='categories': бэкенд привязывает Document к Category.image_document
        if (categoryId) fd.append('category_id', categoryId);

        // FormData — не передаём Content-Type, браузер сам выставит boundary
        const res = await fetch(`${BASE}/upload/`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${tokenStorage.getAccess()}`,
            },
            body: fd,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async downloadFile(relPath) {
        const res = await fetch(
            `${BASE}/download/?path=${encodeURIComponent(relPath)}`,
            { headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` } }
        );
        return res; // возвращаем raw response — caller сам делает blob()
    },

    async searchDocuments(docTypeId, q) {
        if (q.length < 2) return { ok: true, data: { results: [] } };
        const res = await apiFetch(
            `${BASE}/documents/search/?doc_type_id=${docTypeId}&q=${encodeURIComponent(q)}`
        );
        return { ok: res.ok, data: await res.json() };
    },

    async deleteFile(relPath) {
        const res = await apiFetch(
            `${BASE}/delete/?path=${encodeURIComponent(relPath)}`,
            { method: 'DELETE' }
        );
        return { ok: res.ok, data: await res.json() };
    },

    async deleteDocument(id) {
        const res = await apiFetch(`${BASE}/documents/${id}/`, { method: 'DELETE' });
        return { ok: res.ok, data: await res.json() };
    },

    async bulkCreateDocuments(docTypeId, externalIds) {
        const res = await apiFetch(`${BASE}/documents/bulk-create/`, {
            method: 'POST',
            body: JSON.stringify({ doc_type_id: docTypeId, external_ids: externalIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Фильтры-теги ──────────────────────────────────────────────────────────

    async getFilters(axisId = null) {
        const params = axisId ? `?axis_id=${axisId}` : '';
        const res = await apiFetch(`${BASE}/filters/${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async createFilter(filterAxisId, valueIds, isExclude = false) {
        const res = await apiFetch(`${BASE}/filters/`, {
            method: 'POST',
            body: JSON.stringify({
                filter_axis_id: filterAxisId,
                value_ids: valueIds,
                is_exclude: isExclude,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async getDocumentFilters(docId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/filters/`);
        return { ok: res.ok, data: await res.json() };
    },

    async addFilterToDocument(docId, filterId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/filters/`, {
            method: 'POST',
            body: JSON.stringify({ filter_id: filterId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async removeFilterFromDocument(docId, filterId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/filters/${filterId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok, data: res.status !== 204 ? await res.json() : {} };
    },

    async getAxisValues(axisId) {
        const res = await apiFetch(`${BASE}/values/${axisId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async uploadProductDocument(docTypeId, productId, file) {
        const fd = new FormData();
        fd.append('doc_type_id', docTypeId);
        fd.append('product_id', productId);
        fd.append('file', file);
        if (file.lastModified) fd.append('last_modified', String(file.lastModified));

        const res = await fetch(`${BASE}/product-documents/upload/`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` },
            body: fd,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async getProductDocuments(productId, docTypeId = null) {
        const params = new URLSearchParams({ product_id: productId });
        if (docTypeId) params.append('doc_type_id', docTypeId);
        const res = await apiFetch(`${BASE}/product-documents/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async getAccessTokens(productId, docTypeId = null) {
        const params = new URLSearchParams({ product_id: productId });
        if (docTypeId) params.append('doc_type_id', docTypeId);
        const res = await apiFetch(`${BASE}/access-tokens/?${params}`);
        return { ok: res.ok, data: await res.json() };
    },

    async createAccessToken(payload) {
        const res = await apiFetch(`${BASE}/access-tokens/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async revokeAccessToken(id) {
        const res = await apiFetch(`${BASE}/access-tokens/${id}/revoke/`, {
            method: 'POST',
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Галерея ───────────────────────────────────────────────────────────

    async getProductImages(productId) {
        const res = await apiFetch(`${BASE}/gallery/${productId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async getAxisValues(axisId) {
        const res = await apiFetch(`${BASE}/values/${axisId}/`);
        return { ok: res.ok, data: await res.json() };
    },

    // ── Теплообменники ────────────────────────────────────────────────────────

    async getHeatExchangers() {
        const res = await apiFetch(`${BASE}/heat-exchangers/`);
        return { ok: res.ok, data: await res.json() };
    },

    async createHeatExchanger(payload) {
        const res = await apiFetch(`${BASE}/heat-exchangers/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async updateHeatExchanger(id, payload) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteHeatExchanger(id) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/`, { method: 'DELETE' });
        return { ok: res.ok, data: await res.json() };
    },

    async getHeatExchangerFilters(id) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/filters/`);
        return { ok: res.ok, data: await res.json() };
    },

    async addFilterToHeatExchanger(id, filterId) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/filters/`, {
            method: 'POST',
            body: JSON.stringify({ filter_id: filterId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async removeFilterFromHeatExchanger(id, filterId) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/filters/${filterId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok, data: res.status !== 204 ? await res.json() : {} };
    },

    async getHeatExchanger(id) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/`);
        return { ok: res.ok, data: await res.json() };
    },

    async uploadHeatExchangerDrawing(id, file) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(`${BASE}/heat-exchangers/${id}/drawing/`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` },
            body: fd,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async bulkCreateHeatExchangers(items, updateExisting = false) {
        const res = await apiFetch(`${BASE}/heat-exchangers/bulk-create/`, {
            method: 'POST',
            body: JSON.stringify({ items, update_existing: updateExisting }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // Прямые привязки — документы
    async getDocumentProducts(id) {
        const res = await apiFetch(`${BASE}/documents/${id}/products/`);
        return { ok: res.ok, data: await res.json() };
    },
    async addProductsToDocument(id, productIds) {
        const res = await apiFetch(`${BASE}/documents/${id}/products/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },
    async removeProductsFromDocument(id, productIds) {
        const res = await apiFetch(`${BASE}/documents/${id}/products/`, {
            method: 'DELETE',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // Прямые привязки — теплообменники
    async getHeatExchangerProducts(id) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/products/`);
        return { ok: res.ok, data: await res.json() };
    },
    async addProductsToHeatExchanger(id, productIds) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/products/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },
    async removeProductsFromHeatExchanger(id, productIds) {
        const res = await apiFetch(`${BASE}/heat-exchangers/${id}/products/`, {
            method: 'DELETE',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    // ── Наборы комплектующих ──────────────────────────────────────────────────

    async getAccessoryKits() {
        const res = await apiFetch(`${BASE}/accessory-kits/`);
        return { ok: res.ok, data: await res.json() };
    },

    async createAccessoryKit(payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async updateAccessoryKit(id, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteAccessoryKit(id) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/`, { method: 'DELETE' });
        return { ok: res.ok, data: await res.json() };
    },

    async getAccessoryKitFilters(id) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/filters/`);
        return { ok: res.ok, data: await res.json() };
    },

    async addFilterToAccessoryKit(id, filterId) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/filters/`, {
            method: 'POST',
            body: JSON.stringify({ filter_id: filterId }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async removeFilterFromAccessoryKit(id, filterId) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/filters/${filterId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok, data: res.status !== 204 ? await res.json() : {} };
    },

    async getAccessoryKitProducts(id) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/products/`);
        return { ok: res.ok, data: await res.json() };
    },

    async addProductsToAccessoryKit(id, productIds) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/products/`, {
            method: 'POST',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async removeProductsFromAccessoryKit(id, productIds) {
        const res = await apiFetch(`${BASE}/accessory-kits/${id}/products/`, {
            method: 'DELETE',
            body: JSON.stringify({ product_ids: productIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async addAccessoryKitItem(kitId, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/items/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async updateAccessoryKitItem(kitId, itemId, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/items/${itemId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteAccessoryKitItem(kitId, itemId) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/items/${itemId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok };
    },

    // ── Правила наборов комплектующих ─────────────────────────────────────────

    async getAccessoryKitRules(kitId) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/rules/`);
        return { ok: res.ok, data: await res.json() };
    },

    async createAccessoryKitRule(kitId, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/rules/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async updateAccessoryKitRule(kitId, ruleId, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/rules/${ruleId}/`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteAccessoryKitRule(kitId, ruleId) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/rules/${ruleId}/`, {
            method: 'DELETE',
        });
        return { ok: res.ok };
    },

    async addAccessoryKitRuleItem(kitId, ruleId, payload) {
        const res = await apiFetch(`${BASE}/accessory-kits/${kitId}/rules/${ruleId}/items/`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async deleteAccessoryKitRuleItem(kitId, ruleId, itemId) {
        const res = await apiFetch(
            `${BASE}/accessory-kits/${kitId}/rules/${ruleId}/items/${itemId}/`,
            { method: 'DELETE' }
        );
        return { ok: res.ok };
    },

    async updateAccessoryKitRuleItem(kitId, ruleId, itemId, payload) {
        const res = await apiFetch(
            `${BASE}/accessory-kits/${kitId}/rules/${ruleId}/items/${itemId}/`,
            { method: 'PATCH', body: JSON.stringify(payload) }
        );
        return { ok: res.ok, data: await res.json() };
    },

    async parseFolderPaths(paths, productTypeId = null, excludeFolders = ['Архив', 'archive'], docTypeId = null, uploadMode = 'filters') {
        const res = await apiFetch(`${BASE}/parse-folder-paths/`, {
            method: 'POST',
            body: JSON.stringify({
                paths,
                product_type_id: productTypeId,
                doc_type_id: docTypeId,
                exclude_folders: excludeFolders,
                upload_mode: uploadMode,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async bulkSetDocumentFilters(docId, filterIds) {
        const res = await apiFetch(`${BASE}/documents/${docId}/filters/bulk/`, {
            method: 'POST',
            body: JSON.stringify({ filter_ids: filterIds }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async matchProductsByArticle(articles, docTypeId = null, productTypeId = null) {
        const res = await apiFetch(`${BASE}/match-products-by-article/`, {
            method: 'POST',
            body: JSON.stringify({
                articles,
                doc_type_id: docTypeId,
                product_type_id: productTypeId,
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async syncMediaToS3(docTypeCode, externalId = null, force = false) {
        const res = await apiFetch(`${BASE}/sync-to-s3/`, {
            method: 'POST',
            body: JSON.stringify({
                doc_type_code: docTypeCode,
                ...(externalId ? { external_id: externalId } : {}),
                ...(force ? { force: true } : {}),
            }),
        });
        return { ok: res.ok, data: await res.json() };
    },

    async renameDocument(docId, name, docNumber) {
        const res = await apiFetch(`${BASE}/documents/${docId}/rename/`, {
            method: 'PATCH',
            body: JSON.stringify({ name, doc_number: docNumber }),  // undefined-поля не отправляются
        });
        return { ok: res.ok, data: await res.json() };
    },

    async reorderDocumentFiles(docId, files) {
        const res = await apiFetch(`${BASE}/documents/${docId}/files/order/`, {
            method: 'PATCH',
            body: JSON.stringify({ files }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // ── Реестр Росаккредитации (декларации/сертификаты) ─────────────────────
    // Ответ data: {kind, id, url, checked_at, valid_until}; resolve добавляет {found, doc_number}

    async getDocumentRegistry(docId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/registry/`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // registryId: число, ссылка …/view/{id} или null (сброс)
    async setDocumentRegistry(docId, registryId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/registry/`, {
            method: 'PATCH',
            body: JSON.stringify({ registry_id: registryId }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async resolveDocumentRegistry(docId) {
        const res = await apiFetch(`${BASE}/documents/${docId}/registry/resolve/`, { method: 'POST' });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // Массовый поиск: all=false — только документы без найденной записи, true — перепроверить все
    async resolveAllDocumentsRegistry(all = false) {
        const res = await apiFetch(`${BASE}/documents/registry/resolve-all/`, {
            method: 'POST',
            body: JSON.stringify({ all }),
        });
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    async registryTaskStatus(taskId) {
        const res = await apiFetch(`${BASE}/documents/registry/tasks/${taskId}/`);
        return { ok: res.ok, status: res.status, data: await res.json() };
    },

    // ── Синхронизация паспортов ─────────────────────────────────────────────

    async passportImportPreview(documentId, file) {
        const fd = new FormData();
        fd.append('file', file);

        const res = await fetch(`${BASE}/passport-sync/${documentId}/import/preview/`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` },
            body: fd,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async passportImportApply(documentId, file) {
        const fd = new FormData();
        fd.append('file', file);

        const res = await fetch(`${BASE}/passport-sync/${documentId}/import/apply/`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` },
            body: fd,
        });
        return { ok: res.ok, data: await res.json() };
    },

    async passportExportUpdate(documentId, file) {
        const fd = new FormData();
        fd.append('file', file);

        const res = await fetch(`${BASE}/passport-sync/${documentId}/export/`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${tokenStorage.getAccess()}` },
            body: fd,
        });

        if (!res.ok) {
            let error = 'Ошибка обновления паспорта';
            try {
                const data = await res.json();
                error = data?.error || error;
            } catch { /* тело не JSON — оставляем дефолтное сообщение */ }
            return { ok: false, error };
        }

        const blob = await res.blob();

        // Django отдаёт не-ASCII имена в формате RFC 5987:
        // filename*=utf-8''%D0%9F%D0%B0...  (percent-encoded UTF-8),
        // а не filename="...". Сначала пробуем filename*=, затем
        // обычный filename="..." как запасной вариант.
        const disposition = res.headers.get('Content-Disposition') || '';
        const starMatch = disposition.match(/filename\*=utf-8''([^;]+)/i);
        const plainMatch = disposition.match(/filename="?([^";]+)"?/i);

        let filename = 'passport_updated.json';
        if (starMatch) {
            filename = decodeURIComponent(starMatch[1]);
        } else if (plainMatch) {
            filename = plainMatch[1];
        }

        return { ok: true, blob, filename };
    },
};