/** Minimal TF-IDF + cosine similarity used for chatbot intent matching. */
const STOP_WORDS = new Set('a an the is are was were be to of in on at for and or do does can i me my we you your it this that there any what which how when who with near by from about please tell'.split(' '));

function tokenize(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .filter((t) => t && !STOP_WORDS.has(t))
    .map((t) => t.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
}

class TfidfIndex {
  /** @param {Record<string,string[]>} documents label -> example sentences */
  constructor(documents) {
    this.labels = Object.keys(documents);
    const docs = this.labels.map((l) => tokenize(documents[l].join(' ')));
    const df = {};
    docs.forEach((tokens) => new Set(tokens).forEach((t) => { df[t] = (df[t] || 0) + 1; }));
    const n = docs.length;
    this.idf = Object.fromEntries(Object.entries(df).map(([t, d]) => [t, Math.log((1 + n) / (1 + d)) + 1]));
    this.vectors = docs.map((tokens) => this.vectorize(tokens));
  }

  vectorize(tokens) {
    const tf = {};
    tokens.forEach((t) => { tf[t] = (tf[t] || 0) + 1; });
    const v = {};
    let norm = 0;
    Object.entries(tf).forEach(([t, c]) => {
      if (!this.idf[t]) return;
      v[t] = c * this.idf[t];
      norm += v[t] ** 2;
    });
    norm = Math.sqrt(norm) || 1;
    Object.keys(v).forEach((t) => { v[t] /= norm; });
    return v;
  }

  /** Returns [{label, score}] sorted by cosine similarity. */
  rank(text) {
    const q = this.vectorize(tokenize(text));
    return this.labels
      .map((label, i) => ({ label, score: Object.entries(q).reduce((s, [t, w]) => s + w * (this.vectors[i][t] || 0), 0) }))
      .sort((a, b) => b.score - a.score);
  }
}

module.exports = { TfidfIndex, tokenize };
