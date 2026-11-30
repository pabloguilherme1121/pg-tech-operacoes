const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function boot(storageValue, options = {}) {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, {
        innerHTML: '',
        textContent: '',
        value: '',
        handlers: {},
        addEventListener(event, handler) { this.handlers[event] = handler; },
      });
    }
    return elements.get(selector);
  }
  const alerts = [];
  const scope = {
    document: { querySelector: element, querySelectorAll: () => [] },
    localStorage: {
      getItem: () => storageValue,
      setItem: () => {
        if (options.failWrite) throw new Error('quota excedida');
      },
    },
    URL, Blob, Date, Math,
    fp: { value: '' }, ft: { value: '' }, fq: { value: '' }, fs: { value: '' },
    alert: (msg) => { alerts.push(msg); }, confirm: () => true,
    FormData: class { constructor(target) {
      if (target && target._fields) return Object.entries(target._fields);
      return [
        ['projeto', 'PG-portfolio'], ['tipo', 'CI'], ['prioridade', 'P2'],
        ['estado', 'pendente'], ['descricao', 'Teste válido'], ['url', ''],
      ];
    } },
  };
  vm.runInNewContext(source, scope, { filename: 'app.js' });
  return { element, alerts };
}

test('dados locais com arrays inválidos não derrubam o painel', () => {
  assert.doesNotThrow(() => boot('{"records":"inválido","history":[null],"checks":{}}'));
});

test('link javascript salvo previamente nunca vira href clicável', () => {
  const record = {
    id: '1', projeto: 'PG-portfolio', tipo: 'CI',
    prioridade: 'P1', estado: 'pendente', descricao: 'Confira a origem',
    date: '06/11/2026', url: 'javascript:alert(1)',
  };
  const { element } = boot(JSON.stringify({ records: [record], history: [], checks: [] }));
  assert.doesNotMatch(element('#registros').innerHTML, /href=["']javascript:/i);
  assert.match(element('#registros').innerHTML, /Confira a origem/);
});

test('falha no armazenamento mantém novo registro em memória e informa o usuário', () => {
  const { element } = boot(null, { failWrite: true });
  const event = { preventDefault() {}, target: { reset() {} } };
  assert.doesNotThrow(() => element('#form').handlers.submit(event));
  assert.match(element('#registros').innerHTML, /Teste válido/);
  assert.match(element('#storage-status').textContent, /armazenamento/i);
});

test('submit recusa URL com credenciais embutidas ou host vazio em registro comprovado', () => {
  const { element, alerts } = boot(null);
  element('#form').handlers.submit({
    preventDefault() {},
    target: {
      _fields: {
        projeto: 'PG-portfolio', tipo: 'QA', prioridade: 'P1',
        estado: 'comprovado', descricao: 'Credencial', url: 'https://user:pass@example.com/ev',
      },
      reset() {},
    },
  });
  element('#form').handlers.submit({
    preventDefault() {},
    target: {
      _fields: {
        projeto: 'PG-portfolio', tipo: 'QA', prioridade: 'P1',
        estado: 'comprovado', descricao: 'Host vazio', url: 'https://',
      },
      reset() {},
    },
  });
  assert.equal(alerts.length, 2);
  assert.match(element('#registros').innerHTML, /Nenhum registro/);
});

test('prioridade corrompida no submit ou localStorage não injeta atributo HTML', () => {
  const { element } = boot(null);
  element('#form').handlers.submit({
    preventDefault() {},
    target: {
      _fields: {
        projeto: 'PG-portfolio', tipo: 'QA', prioridade: 'P1" onclick="alert(1)',
        estado: 'pendente', descricao: 'Teste XSS', url: '',
      },
      reset() {},
    },
  });
  assert.match(element('#registros').innerHTML, /<span class="priority p2">/);
  assert.doesNotMatch(element('#registros').innerHTML, /<span[^>]*onclick=/i);
});

test('remoção de id inexistente não lança exceção', () => {
  const { element } = boot(null);
  assert.doesNotThrow(() => element('#registros').handlers.click({ target: { dataset: { id: 'inexistente' } } }));
});
