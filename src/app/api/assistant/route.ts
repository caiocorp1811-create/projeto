import { HttpError, jsonBody, notFound, protectedRoute } from "@/lib/api/route";
import { AssistantError, assistantSchema, contextoCliente, contextoGeral, perguntar } from "@/lib/ai/assistant";
import { getAttention, getClientDetail, getDashboard, getTasks } from "@/lib/data";
import { todayInSaoPaulo } from "@/lib/tasks";

/**
 * Assistente de IA. Com `cliente_id`, responde sobre o cliente (contexto,
 * reuniões, carteira, tarefas); sem, ajuda na rotina (pontos de atenção,
 * tarefas, maiores carteiras). A conversa não é guardada no servidor.
 */
export const POST = protectedRoute(async (req) => {
  const { mensagens, cliente_id } = assistantSchema.parse(await jsonBody(req));

  let contexto: string;
  if (cliente_id) {
    const c = await getClientDetail(cliente_id);
    if (!c) throw notFound("Cliente");
    contexto = contextoCliente(c);
  } else {
    const dash = await getDashboard();
    const [pontos, tarefas] = await Promise.all([getAttention(dash), getTasks()]);
    contexto = contextoGeral({
      hoje: todayInSaoPaulo(),
      patrimonio: dash.resumo.patrimonio_total,
      dataReferencia: dash.resumo.data_referencia,
      ativos: dash.resumo.clientes_ativos,
      total: dash.resumo.total_clientes,
      pontos,
      tarefas,
      maiores: dash.lista.clientes.slice(0, 10),
    });
  }

  try {
    return Response.json({ resposta: await perguntar(mensagens, contexto) });
  } catch (e) {
    if (e instanceof AssistantError) throw new HttpError(e.status, e.message);
    throw e;
  }
});
