# RA Invest — checklist de progresso

## Fundação
- [x] Modelo de dados PostgreSQL com valores em centavos (`bigint`) e isolamento por `user_id` — `db/migrations/001_init.sql`
- [x] Dinheiro e datas: BRL, pt-BR, DD/MM/AAAA, America/Sao_Paulo — `src/lib/money.ts`, `src/lib/dates.ts`
- [x] Regras financeiras puras e testadas — `src/lib/finance/*`
- [x] Validação Zod compartilhada por frontend e backend — `src/lib/validation/schemas.ts`
- [x] Banco `pg` (PostgreSQL/Supabase) ou PGlite embutido, migrações versionadas, transações em operações múltiplas
- [x] Autenticação própria: scrypt + sal, sessão em cookie httpOnly/SameSite, recuperação por token com hash e expiração, rate limit, verificação de Origin
- [x] Proteção de rotas (`src/proxy.ts`) e checagem de sessão no layout do app

## Módulos (seções 2–21 da especificação)
- [x] Dashboard com indicadores, gráficos, próximos vencimentos e insights
- [x] Contas bancárias, saldos e transferências neutras
- [x] Receitas e despesas: categorias, recorrência, anexos, duplicar, busca e filtros
- [x] Central de pendências (pagamento parcial, adiar, marcar como pago) e calendário mês/semana/dia
- [x] Cartões: faturas por ciclo de fechamento, parcelamento, estorno, antecipação, pagamento sem duplicar despesa
- [x] Assinaturas e recorrências com histórico de reajustes
- [x] Orçamentos com níveis verde/amarelo/vermelho
- [x] Investimentos (custo médio, aportes/resgates/rendimentos, comparação CDI/IPCA pelo BCB; Ibovespa só com token)
- [x] Dívidas (Price/SAC/sem juros, antecipação a valor presente) e simulações
- [x] Metas com aportes e vínculo a conta/investimento
- [x] Patrimônio líquido sem duplicidade e histórico mensal
- [x] Relatórios (12 tipos) com exportação PDF, Excel e CSV
- [x] Inteligência financeira baseada só nos dados do usuário
- [x] Simuladores (10): juros compostos, aportes/objetivo, reserva, financiamento Price × SAC, empréstimo/custo efetivo, independência financeira, renda fixa com IR, antecipação de dívidas, projeção patrimonial, inflação
- [x] Planejamento 3/6/12 meses com cenários e premissas editáveis
- [x] Importação CSV/Excel/OFX: mapeamento, inversão de sinal, duplicidades, categorização automática, revisão, histórico e desfazer
- [x] Backup completo (JSON) e restauração; estrutura pronta para Open Finance (sem conexões simuladas)
- [x] Notificações configuráveis (tipos e antecedência), lidas/dispensadas
- [x] Configurações: perfil, tema, moeda, notificações, categorias, troca de senha, exportação de dados, exclusão de conta

## Qualidade
- [x] Tema escuro (padrão) e claro, menu retrátil, ação rápida em todas as páginas, modo privacidade, responsivo/mobile
- [x] PWA: manifest, ícones, service worker (não armazena dados financeiros), página offline
- [x] 33 testes automatizados (Vitest) — regras financeiras e integração com banco
- [x] `tsc --noEmit` e `next build` sem erros/avisos
- [x] Teste de fumaça com Playwright: cadastro, todas as 21 páginas, formulários, importação, exportações, backup/restauração, troca de senha, exclusão de conta
- [x] README com instalação, configuração e regras de negócio
