// Типы продукции из папок синхронизации: [{slug, name}] в порядке появления.
// Нужен и панели «Товары, которых нет в 1С», и футеру окна синхронизации
// (кнопка «Проверить все» — только когда такие типы есть).
export const groupByProductType = (configs) => {
    const seen = new Map();
    configs.forEach(c => {
        if (c.product_type_slug && !seen.has(c.product_type_slug)) {
            seen.set(c.product_type_slug, { slug: c.product_type_slug, name: c.product_type_name || c.product_type_slug });
        }
    });
    return [...seen.values()];
};
