import { asset } from "./asset";
// The 18 crewmate colours. Body/shadow values are sampled from the supplied
// crewmate sheet (see scripts/build-assets.py, which uses the same values).
export const COLOURS = [
  { id: "red", label: "Rood", body: "#C41414", shadow: "#7C0C34" },
  { id: "blue", label: "Blauw", body: "#142CD4", shadow: "#0C148C" },
  { id: "green", label: "Groen", body: "#14842C", shadow: "#0C4C2C" },
  { id: "pink", label: "Roze", body: "#EC54BC", shadow: "#AC2CAC" },
  { id: "orange", label: "Oranje", body: "#F47C0C", shadow: "#B43C14" },
  { id: "yellow", label: "Geel", body: "#F4F454", shadow: "#C48C24" },
  { id: "black", label: "Zwart", body: "#3C4C4C", shadow: "#1C1C24" },
  { id: "white", label: "Wit", body: "#D4E4F4", shadow: "#8494BC" },
  { id: "purple", label: "Paars", body: "#6C34BC", shadow: "#2C1C8C" },
  { id: "brown", label: "Bruin", body: "#744C1C", shadow: "#5C2414" },
  { id: "cyan", label: "Cyaan", body: "#3CE4DC", shadow: "#24ACBC" },
  { id: "lime", label: "Limoen", body: "#54EC3C", shadow: "#14AC44" },
  { id: "maroon", label: "Bordeaux", body: "#6C2C3C", shadow: "#3C141C" },
  { id: "rose", label: "Lichtroze", body: "#ECC4D4", shadow: "#D494B4" },
  { id: "banana", label: "Banaan", body: "#FCFCBC", shadow: "#D4BC8C" },
  { id: "gray", label: "Grijs", body: "#8494A4", shadow: "#445464" },
  { id: "tan", label: "Beige", body: "#9C9C8C", shadow: "#544444" },
  { id: "coral", label: "Koraal", body: "#EC747C", shadow: "#B44464" },
] as const;

export type Colour = (typeof COLOURS)[number]["id"];
export type ColourInfo = (typeof COLOURS)[number];

const byId = new Map<string, ColourInfo>(COLOURS.map((c) => [c.id, c]));

export function colourInfo(id: string | null | undefined): ColourInfo | null {
  return id ? byId.get(id) ?? null : null;
}

export function crewmateSrc(id: string | null | undefined): string {
  return asset(`assets/crewmates/${colourInfo(id)?.id ?? "red"}.webp`);
}
