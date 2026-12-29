// Valida los planes de partida contra plan.schema.json y las reglas que el esquema no expresa.
// Uso: node contenido/planes/validar.mjs   (sale con código 1 si algo falla)
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(DIR, "plan.schema.json"), "utf8"));

function check(value, rule, path, errors) {
  if (rule.enum && !rule.enum.includes(value))
    errors.push(`${path}: «${value}» no está en ${rule.enum.join(", ")}`);
  const type = rule.type;
  if (type === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return errors.push(`${path}: no es un objeto`);
    for (const key of rule.required ?? [])
      if (!(key in value)) errors.push(`${path}.${key}: falta`);
    for (const [key, item] of Object.entries(value)) {
      const sub = rule.properties?.[key];
      if (!sub) {
        if (rule.additionalProperties === false) errors.push(`${path}.${key}: campo no previsto`);
        continue;
      }
      check(item, sub, `${path}.${key}`, errors);
    }
  } else if (type === "array") {
    if (!Array.isArray(value)) return errors.push(`${path}: no es una lista`);
    if (rule.minItems !== undefined && value.length < rule.minItems)
      errors.push(`${path}: menos de ${rule.minItems}`);
    if (rule.maxItems !== undefined && value.length > rule.maxItems)
      errors.push(`${path}: más de ${rule.maxItems}`);
    if (rule.uniqueItems && new Set(value).size !== value.length) errors.push(`${path}: repetidos`);
    value.forEach((item, i) => check(item, rule.items, `${path}[${i}]`, errors));
  } else if (type === "string") {
    if (typeof value !== "string") return errors.push(`${path}: no es texto`);
    if (rule.minLength !== undefined && value.length < rule.minLength)
      errors.push(`${path}: menos de ${rule.minLength} caracteres`);
    if (rule.maxLength !== undefined && value.length > rule.maxLength)
      errors.push(`${path}: más de ${rule.maxLength} caracteres`);
    if (rule.pattern && !new RegExp(rule.pattern).test(value))
      errors.push(`${path}: no cumple ${rule.pattern}`);
  } else if (type === "integer" || type === "number") {
    if (typeof value !== "number" || (type === "integer" && !Number.isInteger(value)))
      return errors.push(`${path}: no es ${type}`);
    if (rule.minimum !== undefined && value < rule.minimum)
      errors.push(`${path}: menor que ${rule.minimum}`);
    if (rule.maximum !== undefined && value > rule.maximum)
      errors.push(`${path}: mayor que ${rule.maximum}`);
  } else if (type === "boolean" && typeof value !== "boolean") errors.push(`${path}: no es sí/no`);
  return errors;
}

function rules(plan, errors) {
  const stops = plan.itinerario.flatMap((day) => day.paradas);
  if (plan.itinerario.length !== plan.dias)
    errors.push(`itinerario: ${plan.itinerario.length} días, se esperaban ${plan.dias}`);
  plan.itinerario.forEach((day, i) => {
    if (day.dia !== i + 1) errors.push(`itinerario[${i}].dia: debería ser ${i + 1}`);
    for (let j = 1; j < day.paradas.length; j++) {
      if (day.paradas[j].hora <= day.paradas[j - 1].hora)
        errors.push(`día ${day.dia}: «${day.paradas[j].nombre}» no va después de la anterior`);
    }
  });
  for (const day of plan.itinerario) {
    const last = day.paradas.at(-1);
    const [h, m] = last.hora.split(":").map(Number);
    if (h * 60 + m + last.duracionMin < 20 * 60)
      errors.push(`día ${day.dia}: acaba antes de las 20:00 (falta la noche)`);
  }
  const trips = plan.itinerario.filter((day) => day.excursion).length;
  const maxTrips = plan.dias >= 5 ? 2 : plan.dias >= 3 ? 1 : 0;
  if (trips > maxTrips)
    errors.push(`excursiones: ${trips}, como mucho ${maxTrips} en ${plan.dias} días`);
  const gems = stops.filter((stop) => stop.rincon).length;
  if (gems * 3 < stops.length)
    errors.push(`rincones: ${gems} de ${stops.length}, hace falta al menos un tercio`);
  const names = stops.map((stop) => stop.nombre);
  const repeated = names.filter((name, i) => names.indexOf(name) !== i);
  if (repeated.length > 0) errors.push(`paradas repetidas: ${[...new Set(repeated)].join(", ")}`);
}

const files = readdirSync(DIR).filter(
  (name) => name.endsWith(".json") && name !== "plan.schema.json",
);
let failed = false;
for (const name of files) {
  const errors = [];
  let plan;
  try {
    plan = JSON.parse(readFileSync(join(DIR, name), "utf8"));
  } catch (error) {
    errors.push(`JSON no válido: ${error.message}`);
  }
  if (plan) {
    check(plan, schema, "plan", errors);
    if (errors.length === 0) rules(plan, errors);
    if (plan.id && `${plan.id}.json` !== name)
      errors.push(`id «${plan.id}» no coincide con el fichero`);
  }
  if (errors.length > 0) failed = true;
  const stops = plan?.itinerario?.flatMap((day) => day.paradas ?? []) ?? [];
  console.log(
    `${errors.length === 0 ? "ok " : "MAL"} ${name}${errors.length === 0 ? ` · ${stops.length} paradas, ${stops.filter((s) => s.rincon).length} rincones` : ""}`,
  );
  for (const error of errors) console.log(`    ${error}`);
}
if (files.length === 0) console.log("No hay planes todavía.");
process.exit(failed ? 1 : 0);
