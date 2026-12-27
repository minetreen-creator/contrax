/**
 * The Spanish pages (owner 2026-12-25, "1,2,3"): /es, /es/proyectos/{market} and /es/precios. A large
 * share of framing, drywall, concrete, roofing and painting crews work in Spanish, and the big lead
 * services publish a Spanish version. These pages explain the list and take payment in Spanish.
 * The list itself, and the public records it comes from, are in English, and every page says so.
 * The same rules as the English pages: no names, addresses or phone numbers, and prices as sold. PURE.
 */
import { marketHasNames, marketOwnerOnly, marketContractorOnly, marketSlug, type MarketCounts } from "./market-pages";
import { marketLabel, PRIVATE_MARKETS } from "./private-list";
import type { Faq } from "./market-faq";

const n = (x: number) => x.toLocaleString("es-US");
export const esMarketPath = (market: string): string => `/es/proyectos/${marketSlug(market)}`;
export const ES_HOME = "/es";
export const ES_PRICING = "/es/precios";
export const esMarketTitle = (market: string): string => `Proyectos de construcción en ${marketLabel(market)}: permisos comerciales y obras privadas | Contrax`;
export const esMarketHeading = (market: string): string => `Proyectos de construcción privados y permisos comerciales en ${marketLabel(market)}`;
export const esMarketDescription = (market: string, total: number): string =>
  `${total > 0 ? `${n(total)} proyectos de construcción privados` : "Proyectos de construcción privados"} en ${marketLabel(market)}, tomados de los registros públicos de permisos y planificación: oficinas, locales, apartamentos, bodegas y edificios médicos. La lista completa por $19 durante 14 días.`;
export const ES_INTRO = "Oficinas, locales comerciales, restaurantes, apartamentos, bodegas y edificios médicos, leídos todos los días de los registros públicos de permisos y planificación. No son obras del gobierno. La lista completa llega por correo electrónico cada lunes.";
export const ES_ENGLISH_NOTE = "La lista y los registros públicos están en inglés. Esta página le explica en español qué recibe y cuánto cuesta.";
export const ES_DISCLAIMER = "Esta información viene de registros públicos. Los planes cambian, se atrasan o se cancelan, y aparecer en la lista no es una promesa de trabajo.";
export const ES_LOCKED = "En la lista de pago";

export function esStats(market: string, c: MarketCounts): { label: string; value: number }[] {
  return [
    { label: `Proyectos privados en ${marketLabel(market)}`, value: c.total },
    { label: "Planes iniciales y cambios de zonificación", value: c.early },
    { label: "Permisos solicitados o emitidos", value: c.filed },
    { label: "Presentados en los últimos 30 días", value: c.month },
  ].filter((s) => s.value > 0);
}

/** What the paid list names in this market, in one sentence. Never promises a name the records do not give. */
export function esNamed(market: string, c: MarketCounts): string {
  if (!marketHasNames(market)) return `Los registros públicos de ${marketLabel(market)} no nombran a las empresas. La lista le da la dirección, el tipo de trabajo, el tamaño y el estado de cada proyecto.`;
  const parts = [c.contractor ? `${n(c.contractor)} nombran al contratista` : "", c.designer ? `${n(c.designer)} nombran al arquitecto o ingeniero` : "", c.owner ? `${n(c.owner)} nombran al propietario` : ""].filter(Boolean);
  if (parts.length === 0) return "Por ahora estos registros no nombran al contratista ni al propietario. La lista le da la dirección, el tipo de trabajo, el tamaño y el estado de cada proyecto.";
  const only = marketOwnerOnly(market) ? " Estos registros nombran a los propietarios, no a los contratistas." : marketContractorOnly(market) ? " Estos registros nombran a los contratistas, no a los propietarios." : "";
  return `De estos, ${parts.join(", ")}. Esos nombres están en la lista de pago.${only}`;
}

export function esMarketFaq(market: string, c: MarketCounts): Faq[] {
  const place = marketLabel(market);
  if (!c || c.total <= 0) return [];
  const stages = c.early && c.filed
    ? `: ${n(c.early)} son planes iniciales o cambios de zonificación, antes de que se elija al constructor, y ${n(c.filed)} son permisos solicitados o emitidos`
    : c.filed ? ", todos permisos solicitados o emitidos" : c.early ? ", todos planes iniciales o cambios de zonificación" : "";
  return [
    { q: `¿Cuántos proyectos de construcción privados hay en la lista de ${place}?`, a: `${n(c.total)} en este momento${stages}.${c.month ? ` ${n(c.month)} se presentaron en los últimos 30 días.` : ""} Los proyectos salen de la lista cuando tienen más de cuatro meses, así que el número cambia todos los días.` },
    { q: `¿De dónde viene la información de ${place}?`, a: `De los registros públicos de permisos y planificación de ${place}, leídos todos los días. Son obras comerciales privadas: oficinas, locales, restaurantes, apartamentos, bodegas y edificios médicos. No se incluyen casas, reparaciones pequeñas ni obras del gobierno.` },
    { q: "¿La lista nombra al contratista o al propietario?", a: esNamed(market, c) + " Un proyecto cuyo registro no nombra a nadie sigue en la lista, con su dirección y sus detalles." },
    { q: "¿Cómo sé qué proyectos todavía aceptan cotizaciones?", a: "El registro no lo dice, y ninguna lista de permisos puede decirlo: nadie presenta ese dato ante la ciudad. Cada proyecto muestra cuándo se presentó, en qué etapa está y de qué tamaño es. Empiece por los más recientes y llame. Un plan inicial casi nunca tiene constructor todavía. Un permiso emitido casi siempre lo tiene, y la pregunta es si su oficio ya fue contratado." },
    { q: "¿La lista está en español?", a: "No. La lista llega en inglés, igual que los registros públicos de donde viene: dirección, tipo de trabajo, tamaño, costo, estado, fecha y los nombres de las empresas cuando el registro los da." },
    { q: `¿Cuánto cuesta la lista de ${place}?`, a: `$19 por la lista completa de ${place} durante 14 días, un solo pago que no se renueva. $49 al mes para recibirla cada lunes. Hasta cuatro mercados cuestan $129 al mes, todos los mercados $249 al mes, y un informe único de todos los mercados cuesta $149.` },
  ];
}

export const ES_PLANS: readonly { name: string; price: string; what: string }[] = [
  { name: "Pase de 14 días", price: "$19, un solo pago", what: "La lista completa de un mercado durante 14 días. No se renueva y no se reembolsa. Si pasa a un plan mensual dentro de los 14 días, los $19 se descuentan de su primer mes." },
  { name: "Un mercado", price: "$49 al mes", what: "La lista completa de un mercado, por correo electrónico cada lunes." },
  { name: "Varios mercados", price: "$129 al mes", what: "Hasta cuatro mercados, cada lunes." },
  { name: "Acceso total", price: "$249 al mes", what: "Todos los mercados, con una lista nueva cada lunes y los proyectos nuevos por correo electrónico cada mañana." },
  { name: "Informe de todos los mercados", price: "$149, un solo pago", what: "Todos los mercados una sola vez. No se renueva y no se reembolsa." },
];
export const ES_PLANS_NOTE = "El plan anual cuesta diez meses en lugar de doce. Para los planes de varios mercados, el acceso total, el informe y el plan anual, el pago se hace en la página de precios en inglés.";
export const ES_WHAT_YOU_GET: readonly string[] = ["La dirección del proyecto", "El tipo de trabajo", "El tamaño y el costo, cuando el registro los da", "El estado y la fecha", "El contratista, el propietario y el arquitecto o ingeniero, cuando el registro público los nombra", "Un teléfono, cuando el registro lo incluye"];
export const ES_MARKETS = PRIVATE_MARKETS;
