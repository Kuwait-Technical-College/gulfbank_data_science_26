import { useEffect, useState } from 'react';

// The model data are plain script files written by dashboard/tools/export_*.py (window.FRAUD_DATA / window.CREDIT_DATA).
// The page shell gives their versioned URLs in window.__DATA_URLS__; each file is fetched the first time a page needs it.
const GLOBALS = { fraud: 'FRAUD_DATA', credit: 'CREDIT_DATA' };
const FILES = { fraud: 'data/fraud_data.js', credit: 'data/credit_data.js' };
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
        reject(new Error(`${FILES[name]} could not be loaded. Run: python dashboard/tools/export_${name === 'fraud' ? 'data' : 'credit'}.py`));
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
