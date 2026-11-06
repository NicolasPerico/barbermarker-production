# Fluxo de trabalho

A branch `main` guarda a base do projeto. Faça alterações em branches separadas e abra um Pull Request para integrar na `main`.

A branch inicial para melhorias no login é `login-ux`.

## Trabalhar no login

```bash
git switch login-ux
git pull --ff-only
# edite os arquivos
npm run typecheck
npm test
git add caminho/do/arquivo
git commit -m "Melhora a experiência de login"
git push
```

No GitHub, abra um Pull Request de `login-ux` para `main`.

## Começar outra tarefa

```bash
git switch main
git pull --ff-only
git switch -c feature/nome-da-tarefa
```

O primeiro `git push` configura automaticamente o acompanhamento da branch remota neste clone.

Não versione `.env`, senhas, dependências, builds ou arquivos ZIP. Use `.env.example` como referência e mantenha as credenciais locais.
