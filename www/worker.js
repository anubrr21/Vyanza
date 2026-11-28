import { train, learnPreference } from './engine/model.js';
onmessage = e => {
  const { id, records } = e.data;
  try { postMessage({ id, model: train(records), pref: learnPreference(records) }); } catch (err) { postMessage({ id, error: String(err) }); }
};
