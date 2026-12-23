import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import ui from "@/components/ui/ui.module.css";
import { getImports } from "@/lib/data";
import { ImportarView } from "./importar-view";

export const metadata: Metadata = { title: "Importar" };

export default async function ImportarPage() {
  const importacoes = await getImports();

  return (
    <>
      <PageHeader linhas={["Importar", "dados"]}>
        <p className={`${ui.muted} rv`} style={{ maxWidth: 460, fontSize: 16, lineHeight: 1.5, animationDelay: "220ms" }}>
          Envie os dois relatórios do HUB XP: Minha carteira e Diversificação. Cada importação atualiza o perfil dos clientes e entra no histórico; reenviar no mesmo dia substitui, sem duplicar.
        </p>
      </PageHeader>
      <ImportarView importacoes={importacoes} />
    </>
  );
}
