type SnakeCharacter<Character extends string> = Character extends "-" | "."
  ? "_"
  : Character extends Lowercase<Character>
    ? Character
    : `_${Lowercase<Character>}`;

export type SnakeCase<Value extends string> = Value extends `${infer Head}${infer Tail}`
  ? `${SnakeCharacter<Head>}${SnakeCase<Tail>}`
  : Value;

export function snakeCase<Value extends string>(value: Value): SnakeCase<Value> {
  return value
    .replace(/[-.]/g, "_")
    .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`) as SnakeCase<Value>;
}

export function fromSnakeCase<const Values extends readonly string[]>(
  values: Values,
  value: SnakeCase<Values[number]>
): Values[number] {
  const match = values.find((candidate) => snakeCase(candidate) === value);
  if (match === undefined) throw new Error(`Unknown value ${value}`);
  return match;
}
