/**
 * Evaluates the showIf conditions of VIA menus, such as "{id_qmk_rgb_matrix_effect} != 0 && {id_x} == 2", without
 * running code from the definition file.
 */

type Token =
  { kind: 'num'; value: number } | { kind: 'ref'; name: string } | { kind: 'op'; op: string }

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  const re = /\s*(?:(\d+(?:\.\d+)?)|\{([A-Za-z_][\w]*)\}|(==|!=|<=|>=|&&|\|\||[<>!()]))/y
  let pos = 0
  while (pos < text.length) {
    if (/^\s*$/.test(text.slice(pos))) break
    re.lastIndex = pos
    const m = re.exec(text)
    if (!m) throw new Error(`Unexpected "${text.slice(pos).trim()}" in condition "${text}"`)
    pos = re.lastIndex
    if (m[1] !== undefined) tokens.push({ kind: 'num', value: Number(m[1]) })
    else if (m[2] !== undefined) tokens.push({ kind: 'ref', name: m[2] })
    else tokens.push({ kind: 'op', op: m[3] ?? '' })
  }
  return tokens
}

export function evaluateCondition(text: string, lookup: (name: string) => number): boolean {
  const tokens = tokenize(text)
  let i = 0
  const peek = () => tokens[i]
  const isOp = (op: string) => {
    const t = peek()
    return t?.kind === 'op' && t.op === op
  }

  function primary(): number {
    const t = tokens[i++]
    if (!t) throw new Error(`Condition "${text}" ends early`)
    if (t.kind === 'num') return t.value
    if (t.kind === 'ref') return lookup(t.name)
    if (t.op === '!') return primary() ? 0 : 1
    if (t.op === '(') {
      const v = or()
      if (!isOp(')')) throw new Error(`Missing ) in condition "${text}"`)
      i++
      return v
    }
    throw new Error(`Unexpected ${t.op} in condition "${text}"`)
  }
  function comparison(): number {
    let v = primary()
    for (;;) {
      const t = peek()
      if (t?.kind !== 'op' || !['==', '!=', '<', '>', '<=', '>='].includes(t.op)) return v
      i++
      const rhs = primary()
      v = Number(
        t.op === '=='
          ? v === rhs
          : t.op === '!='
            ? v !== rhs
            : t.op === '<'
              ? v < rhs
              : t.op === '>'
                ? v > rhs
                : t.op === '<='
                  ? v <= rhs
                  : v >= rhs,
      )
    }
  }
  function and(): number {
    let v = comparison()
    while (isOp('&&')) {
      i++
      const rhs = comparison()
      v = Number(!!v && !!rhs)
    }
    return v
  }
  function or(): number {
    let v = and()
    while (isOp('||')) {
      i++
      const rhs = and()
      v = Number(!!v || !!rhs)
    }
    return v
  }

  const result = or()
  if (i !== tokens.length) throw new Error(`Unexpected text at the end of condition "${text}"`)
  return !!result
}
