import { useEffect, useState } from 'react';

// The model data are plain script files written by dashboard/tools/export_*.py (window.FRAUD_DATA / CREDIT_DATA / MODEL_INFO).
// The page shell gives their versioned URLs in window.__DATA_URLS__; each file is fetched the first time a page needs it.
const GLOBALS = { fraud: 'FRAUD_DATA', credit: 'CREDIT_DATA', models: 'MODEL_INFO' };
const FILES = { fraud: 'data/fraud_data.js', credit: 'data/credit_data.js', models: 'data/model_info.js' };
const EXPORTERS = { fraud: 'export_data.py', credit: 'export_credit.py', models: 'export_models.py' };
const pending = {};

export function loadDataset(name) {
  const key = GLOBALS[name];
  if (window[key]) return Promise.resolve(window[key]);
  if (!pending[name]) {
    pending[name] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = (window.__DATA_URLS__ && window.__DATA_URLS__[name]) || `/${FILES[name]}`;
      s.async = true;
      s.onload = () => (window[key] ? resolve(window[key]) : reject(new Error(`${FILES[name]} is empty`)));
      s.onerror = () => {
        delete pending[name];
        reject(new Error(`${FILES[name]} could not be loaded. Run: python dashboard/tools/${EXPORTERS[name]}`));
      };
      document.head.appendChild(s);
    });
  }
  return pending[name];
}

export function useDataset(name) {
  const [state, setState] = useState(() => (window[GLOBALS[name]] ? { data: window[GLOBALS[name]] } : {}));
  useEffect(() => {
    if (state.data) return undefined;
    let live = true;
    loadDataset(name).then((data) => live && setState({ data }), (error) => live && setState({ error }));
    return () => { live = false; };
  }, [name, state.data]);
  return state;
}
