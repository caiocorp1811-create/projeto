import { z } from "zod";

/** Ícones disponíveis para os atalhos (os nomes batem com o mapa da tela). */
export const LINK_ICONS = ["globe", "mail", "users", "map", "building", "link", "chart", "calendar"] as const;

/** Só http(s): nada de javascript: ou data: num link clicável. */
const url = z
  .string()
  .trim()
  .max(2000)
  .transform((u) => (/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`))
  .refine((u) => {
    try {
      const p = new URL(u);
      return p.protocol === "https:" || p.protocol === "http:";
    } catch {
      return false;
    }
  }, "Endereço inválido (use http:// ou https://).");

export const linkSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(60),
  url,
  icone: z.enum(LINK_ICONS).optional(),
});

export const updateLinkSchema = linkSchema.partial().refine((v) => Object.keys(v).length > 0, "Envie ao menos um campo.");

type LinkRow = { id: string; label: string; url: string; icon: string; position: number };

export const quickLinkDto = (l: LinkRow) => ({ id: l.id, nome: l.label, url: l.url, icone: l.icon, ordem: l.position });
