# RA Invest

Controle financeiro pessoal completo, com contas, receitas e despesas, cartões de crédito, pendências, orçamentos, investimentos, dívidas, metas, patrimônio, relatórios, simuladores, planejamento, importação de extratos e notificações.

- **Stack:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4 + PostgreSQL
- **Padrões:** BRL, pt-BR, datas DD/MM/AAAA, fuso America/Sao_Paulo
- **Valores monetários:** sempre inteiros em centavos (`bigint` no banco), sem ponto flutuante

---

## Instalação

Requisitos: **Node.js 20.9+** (testado com 22) e npm.

```bash
npm install
cp .env.example .env      # opcional: veja "Configuração"
npm run dev               # http://localhost:3000
```

Sem `DATABASE_URL`, o app usa um **PostgreSQL embutido (PGlite)**, gravado em `./data/pglite`. Não é preciso instalar nada para começar. As migrações rodam automaticamente na primeira conexão.

Abra `/cadastro` e crie sua conta. As categorias padrão são criadas automaticamente, e nenhum dado fictício é inserido.

### Produção

```bash
npm run build
npm start                 # porta 3000 (use PORT=xxxx para mudar)
```

Em produção, use um PostgreSQL gerenciado via `DATABASE_URL` e sirva o app por **HTTPS**: o cookie de sessão é `Secure` quando `NODE_ENV=production`.

## App Android

O app Android usa **Capacitor 8**. Ele abre o RA Invest publicado num WebView nativo, com ícone, splash e barra de status próprios. As telas, as regras e os dados são os mesmos do site, e toda atualização publicada vale no app na hora.

O APK é compilado pelo **GitHub Actions** (`.github/workflows/android.yml`) a cada push em `main`. O resultado fica no release **`android-latest`**, para baixar direto no celular.

1. Publique o site (por exemplo, Vercel + Supabase).
2. Crie a variável de repositório **`APP_URL`** com o endereço https do **seu** site publicado, em *Settings → Secrets and variables → Actions → Variables*, e rode o workflow (*Actions → App Android → Run workflow*). Sem ela, o build falha de propósito e nenhum APK é publicado, porque o app nunca deve abrir um servidor que não seja o seu.
3. No celular, abra *Releases → android-latest*, baixe `RA-Invest.apk` e permita a instalação de apps dessa fonte.

Detalhes:

- **Downloads:** no app, relatórios (PDF/Excel/CSV), backup e anexos são salvos pela folha de compartilhamento do Android (`src/lib/client/native.ts`).
- **Sem conexão:** o app mostra `mobile/www/offline.html`. Nenhum dado financeiro fica no aparelho, e o backup automático do Android está desativado.
- **Assinatura:** o APK de teste usa uma chave fixa versionada (`android/app/ra-invest-test.keystore`), para que cada versão nova instale por cima da anterior. Para publicar na Play Store, gere uma chave privada e informe-a pelos segredos `ANDROID_KEYSTORE_*`, lidos em `android/app/build.gradle`.
- **Ícones e splash:** são gerados por `node scripts/android-assets.mjs`.
- **Build local** (exige JDK 21 e Android SDK): `npx cap sync android && cd android && ./gradlew assembleDebug`.
- **iPhone:** instale pelo Safari (*Compartilhar → Adicionar à Tela de Início*). Um app iOS nativo exige Mac e conta Apple Developer.

## Configuração (`.env`)

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | Em produção | String de conexão PostgreSQL (local, **Supabase**, Neon, RDS…). Sem ela, o app usa o PGlite. |
| `PGLITE_DIR` | Não | Pasta do PGlite (padrão `data/pglite`). Use `memory` para um banco volátil. |
| `APP_URL` | Sim, para e-mails | URL pública, usada no link de redefinição de senha. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Não | Envio do e-mail de recuperação de senha. Sem SMTP, o link é impresso no console do servidor (somente fora de produção). |
| `BRAPI_TOKEN` | Não | Token da [brapi.dev](https://brapi.dev). É usado **somente no servidor** para a série do Ibovespa. Sem ele, o Ibovespa não é exibido; CDI e IPCA vêm da API pública do Banco Central (SGS). |

### Usando Supabase

1. Crie um projeto no Supabase e copie a *connection string* (Settings → Database → URI, modo *session* ou *transaction pooler*).
2. Defina `DATABASE_URL=postgresql://...` no `.env`.
3. Rode `npm run db:migrate`, ou simplesmente inicie o app, que aplica as migrações sozinho.

O app usa o Supabase apenas como PostgreSQL. A autenticação é própria e fica no servidor, então nenhuma chave do Supabase vai para o frontend.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm test` | Testes automatizados (Vitest; banco PGlite em memória) |
| `npm run lint` | Checagem de tipos (`tsc --noEmit`) |
| `npm run db:migrate` | Aplica as migrações de `db/migrations` no banco configurado |
| `npm run icons` | Regera os ícones PNG do PWA a partir de `public/icons/icon.svg` |

## Arquitetura

```
db/migrations/           SQL versionado (tabela _migrations)
src/proxy.ts             proteção de rotas (Next 16 "proxy", antigo middleware)
src/lib/money.ts         centavos, parsing e formatação BRL
src/lib/dates.ts         datas ISO, fuso São Paulo, DD/MM/AAAA
src/lib/finance/         regras de negócio puras (sem I/O), cobertas por testes
  ledger.ts              efeitos de cada lançamento no saldo
  cards.ts               ciclo de fatura, parcelas, estorno, antecipação
  debts.ts               Price/SAC, valor presente, amortização extra
  engine.ts              agrega tudo: saldos, patrimônio, indicadores
  planning.ts, insights.ts, notifications.ts, simulators.ts, recurrence.ts, investments.ts
src/lib/validation/      schemas Zod usados no cliente e no servidor
src/lib/server/          banco, autenticação, serviços (transações SQL), HTTP
src/app/api/             rotas de API (auth, CRUD genérico, ações, backup, anexos, índices)
src/app/(auth)/          entrar, cadastro, recuperar e redefinir senha
src/app/(app)/           21 páginas do aplicativo
src/components/          UI, formulários, gráficos, shell
tests/                   testes das regras financeiras e dos serviços
```

O cliente carrega todos os dados do usuário em `/api/data`, via SWR. Os cálculos rodam no motor `createEngine`, o mesmo código usado nos testes. Cada escrita passa por validação Zod no servidor, pela verificação de posse (`user_id`) de cada referência e por uma transação SQL quando envolve mais de um registro.

## Regras de negócio principais

- **Saldo da conta** = saldo inicial + lançamentos **pagos** ou parcialmente pagos (pelo valor pago). Pendências não alteram o saldo realizado; aparecem como "previsto".
- **Transferências** movem dinheiro entre contas e **não** são receita nem despesa.
- **Cartão de crédito:**
  - A fatura é identificada pelo mês de vencimento.
  - Compras feitas no dia do fechamento ou depois entram na fatura seguinte.
  - O parcelamento distribui os centavos restantes na 1ª parcela.
  - As parcelas contam como despesa no mês da fatura.
  - **Pagar a fatura não gera nova despesa**: é só uma saída da conta que reduz o limite usado.
  - O estorno cancela as parcelas futuras e credita as já faturadas.
  - A antecipação traz parcelas para a fatura aberta, com desconto opcional.
- **Investimentos:** aportes e resgates não são receita nem despesa comum. O custo é calculado pelo custo médio. Somente rendimentos e dividendos contam como receita.
- **Dívidas:**
  - Cronograma Price, SAC ou sem juros, com arredondamento em centavos; a última parcela absorve a diferença.
  - Quitação antecipada pelo valor presente: `VP = parcela / (1 + i)^(dias/30)`.
- **Patrimônio líquido** = contas + investimentos + bens − (saldo de dívidas + limite usado nos cartões). As metas são apenas reservas de destinação e não entram na soma, o que evita contar o mesmo dinheiro duas vezes.
- **Recorrências** geram lançamentos pendentes até o fim do mês seguinte, de forma idempotente (índice único por recorrência e data). Recorrências no cartão viram compras na data da cobrança.
- Editar ou excluir qualquer lançamento recalcula todos os saldos, porque eles são derivados e nunca armazenados.

## Segurança

- Senhas com **scrypt** e sal aleatório, nunca em texto puro; comparação em tempo constante, inclusive para e-mails inexistentes.
- Sessão por token aleatório guardado como hash SHA-256 no banco; cookie `httpOnly`, `SameSite=Lax` e `Secure` em produção; validade de 30 dias com renovação.
- Recuperação de senha:
  - Token de uso único, guardado como hash, com validade de 1 hora.
  - A resposta é idêntica exista ou não o e-mail.
  - Redefinir a senha encerra todas as sessões.
- Rotas de API:
  - Exigem sessão e validam o cabeçalho `Origin` nas escritas (proteção CSRF).
  - Têm rate limit em login, cadastro e recuperação.
  - Filtram tudo por `user_id`.
- Cabeçalhos de segurança: `X-Frame-Options`, `nosniff`, `Referrer-Policy` e `Permissions-Policy`.
- Anexos limitados a 5 MB e a uma lista de tipos MIME permitidos, servidos com `Content-Disposition` e somente ao dono.
- Nenhuma chave de API no frontend; `BRAPI_TOKEN` é lido só no servidor.
- O service worker nunca armazena respostas de `/api`.

## Testes

```bash
npm test
```

São 33 testes: 24 de regras financeiras puras e 9 de integração com o banco (PGlite em memória). Eles cobrem:

- Ciclo de fatura e parcelamento
- Pagamento de fatura sem dupla contagem
- Estorno e antecipação
- Transferências neutras
- Pendências e pagamento parcial
- Aportes, que não são despesa
- Price/SAC e valor presente
- Recorrências idempotentes
- Isolamento entre usuários
- Importação, desfazer, backup e restauração
- Simuladores e IR regressivo

## Limitações conhecidas

- A autenticação é própria (não usa o Supabase Auth). Não há login social nem 2FA.
- O rate limit fica em memória, por instância. Com várias instâncias, use um limitador compartilhado (Redis, por exemplo).
- As notificações aparecem só dentro do app. Não há e-mail ou push para alertas.
- O saldo restante de fatura paga parcialmente não gera juros rotativos automáticos; registre os encargos como despesa.
- A rentabilidade da carteira comparada ao CDI/IPCA é simples, não ponderada pelo tempo (TWR). Preços de ativos são informados manualmente.
- Open Finance: a estrutura existe (`external_connections`), mas exige um provedor regulado. Nenhuma conexão é simulada.
- Os campos de data nativos seguem o idioma do navegador/sistema operacional (em navegadores pt-BR aparecem como DD/MM/AAAA).
