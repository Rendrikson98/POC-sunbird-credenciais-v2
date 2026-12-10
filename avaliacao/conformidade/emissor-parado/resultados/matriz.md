# Emissor parado

52 itens (50 íntegros, 10 deles revogados, e 2 adulterados). `ok` = resultado correto frente à verdade conhecida da amostra; `n/a` = revogação das adulteradas, que não conta.

| Estado | Containers | Assinatura (externa) | Revogação (externa) | verify do Sunbird: assinatura | verify do Sunbird: revogação |
|---|---|---|---|---|---|
| 1 tudo no ar | credential=running gateway=running identity=running oid4vc-service=running | ok: ok 52 | ok: ok 50, n/a 2 | ok: ok 52 | ok: ok 50, n/a 2 |
| 2 credential parado | credential=exited gateway=running identity=running oid4vc-service=running | ok: ok 52 | indisponivel: indisponivel 50, n/a 2<br>_indisponivel: status list: timeout_ | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ |
| 3 credential + identity + gateway parados | credential=exited gateway=exited identity=exited oid4vc-service=running | indisponivel: indisponivel 52<br>_indisponivel: DID não resolvido: ECONNREFUSED_ | indisponivel: indisponivel 52<br>_indisponivel: sem DID não há como validar a lista_ | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ |
| 4 parados + cache | credential=exited gateway=exited identity=exited oid4vc-service=running | ok: ok 52 | ok: ok 50, n/a 2 | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ | indisponivel: indisponivel 52<br>_indisponivel: HTTP ECONNREFUSED_ |
