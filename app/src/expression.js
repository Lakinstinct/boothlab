// Safe arithmetic evaluator for layout expressions.
// Photo-booth layout files store slot geometry as strings such as
// "x * 0.555", "1.5 * y * 0.40812" or "200". `x` is the canvas width and
// `y` the canvas height. Nothing here uses eval(); the grammar is numbers,
// the two variables, + - * / and parentheses.

const TOKEN = /\s*(\d+(?:\.\d+)?|\.\d+|[xy]|[-+*/()])/y;

export function tokenize(input) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  let index = 0;
  while (index < input.length) {
    if (/\s/.test(input[index])) {
      index += 1;
      TOKEN.lastIndex = index;
      continue;
    }
    TOKEN.lastIndex = index;
    const match = TOKEN.exec(input);
    if (!match || match.index !== index) {
      throw new Error(`Unexpected character "${input[index]}" in expression "${input}"`);
    }
    tokens.push(match[1]);
    index = TOKEN.lastIndex;
  }
  return tokens;
}

export function evaluateExpression(expression, dims = {}) {
  if (typeof expression === 'number') {
    if (!Number.isFinite(expression)) throw new Error(`Not a finite number: ${expression}`);
    return expression;
  }
  if (expression === undefined || expression === null || expression === '') {
    throw new Error('Empty expression');
  }
  const tokens = tokenize(String(expression));
  let position = 0;

  const peek = () => tokens[position];
  const take = () => tokens[position++];

  function parseExpression() {
    let value = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = take();
      const right = parseTerm();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  function parseTerm() {
    let value = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = take();
      const right = parseFactor();
      if (op === '*') {
        value *= right;
      } else {
        if (right === 0) throw new Error(`Division by zero in expression "${expression}"`);
        value /= right;
      }
    }
    return value;
  }

  function parseFactor() {
    const token = take();
    if (token === undefined) throw new Error(`Unexpected end of expression "${expression}"`);
    if (token === '-') return -parseFactor();
    if (token === '+') return parseFactor();
    if (token === '(') {
      const value = parseExpression();
      if (take() !== ')') throw new Error(`Missing ")" in expression "${expression}"`);
      return value;
    }
    if (token === 'x') return Number(dims.x ?? 0);
    if (token === 'y') return Number(dims.y ?? 0);
    if (/^\d/.test(token) || token.startsWith('.')) return Number(token);
    throw new Error(`Unexpected token "${token}" in expression "${expression}"`);
  }

  const result = parseExpression();
  if (position !== tokens.length) {
    throw new Error(`Unexpected trailing tokens in expression "${expression}"`);
  }
  if (!Number.isFinite(result)) throw new Error(`Expression "${expression}" is not a finite number`);
  return result;
}
