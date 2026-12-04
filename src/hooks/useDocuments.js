import { useState, useEffect, useCallback } from 'react';
import { mediaApi } from '../api/media';

export function useDocuments(search) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (q = '') => {
    setLoading(true);
    setError('');
    try {
      const { ok, data } = await mediaApi.getDocuments(q);
      if (ok) setDocuments(data.documents || []);
      else setError('Ошибка загрузки документов');
    } catch {
      setError('Ошибка загрузки документов');
    } finally {
      setLoading(false);
    }
  }, []);

  // Один эффект на всё: на монтировании запрос уходит сразу, а ввод в поиске
  // дебаунсится. Раньше здесь было два эффекта (немедленный `load('')` + таймер
  // 350 мс), и на монтировании уходило два одинаковых запроса: второй приходил
  // через 350 мс, ставил loading — а loading прячет список, то есть сносил
  // открытый в этот момент редактор названия/ссылки реестра вместе с введённым
  // текстом (тесты EditableName и ручного ввода ссылки ловили именно это).
  useEffect(() => {
    const t = setTimeout(() => load(search), search ? 350 : 0);
    return () => clearTimeout(t);
  }, [search, load]);

  return { documents, loading, error, reload: () => load(search) };
}

export function useFormData() {
  const [docTypes, setDocTypes] = useState([]);
  const [axes, setAxes] = useState([]);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    mediaApi.getFormData()
      .then(({ ok, data }) => {
        if (ok) {
          setDocTypes(data.doc_types || []);
          setAxes(data.axes || []);
          setCategories(data.categories || []);
        }
      });
  }, []);

  return { docTypes, axes, categories };
}
