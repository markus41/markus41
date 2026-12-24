// Picks each language line from recent work: most used first, up to three, one group per line.
const SHOWN = 3, MIN_SCORE = 5;

export function languageRows({ groups, always = [], aliases = {} }, scores) {
  const total = {};
  for (const [name, score] of Object.entries(scores)) {
    const label = aliases[name] ?? name;
    total[label] = (total[label] ?? 0) + score;
  }
  const score = (name) => total[name] ?? 0;
  return Object.entries(groups).flatMap(([group, names]) => {
    const used = names.filter((name) => score(name) >= MIN_SCORE || always.includes(name));
    const top = used.sort((a, b) => score(b) - score(a)).slice(0, SHOWN);
    return top.length ? [[`Languages.${group}`, top.join(', ')]] : [];
  });
}
