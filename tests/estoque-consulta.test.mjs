// Casamento nome da lista ↔ produto do estoque (shared/estoque-consulta.js).
// Os nomes do "sistema" abaixo são cópia de produtos reais do catálogo da loja,
// com as grafias que aparecem lá (XAIOMI, PRO +, GOLD, LILÁS, espaços duplos).
import test from "node:test";
import assert from "node:assert/strict";

await import("../shared/estoque-consulta.js");
const E = globalThis.EstoqueConsulta;

const SISTEMA = [
  ["MOTOROLA MOTO G17 4/128GB ROXO", 1],
  ["MOTOROLA MOTO G17 4/256GB AZUL CLARO", 4],
  ["MOTOROLA MOTO G17  4/256GB ROXO", 1],
  ["MOTOROLA EDGE 70 FUSION 8/256GB VERDE", 1],
  ["XIAOMI REALME C75 5G 8/256GB GOLD", 1],
  ["XIAOMI REALME C75 5G 8/256GB PRETO", 1],
  ["XIAOMI REALME C75 8/256GB PRETO", 0],
  ["XIAOMI POCO C75 8/256GB PRETO", 0],
  ["REALME C75x 8/256gb PINK", 0],
  ["CAPINHA SAMSUNG A17 TRANSPARENTE", 0],
  ["PELICULA A16/A26/A17", 49],
  ["SAMSUNG GALAXY A17 4G  4/128GB CINZA", 3],
  ["SAMSUNG GALAXY A17 5G  4/128GB PRETO", 0],
  ["SAMSUNG GALAXY A57 5G 8/256GB CINZA", 3],
  ["SAMSUNG GALAXY A57 5G 8/256GB LILÁS", 3],
  ["SAMSUNG GALAXY S26 ULTRA 12/256GB BRANCO", 1],
  ["SAMSUNG GALAXY S26 12/256GB  PRETO", 0],
  ["XIAOMI REDMI 15C 4/256GB PRETO", 7],
  ["XIAOMI REDMI 15C 4/256GB AZUL", 0],
  ["XIAOMI REDMI 15C 4/256GB VERDE", 1],
  ["XAIOMI REDMI NOTE 15 PRO 4G 8/256GB AZUL", 3],
  ["XIAOMI REDMI NOTE 15 PRO 5G 8/256GB PRETO", 1],
  ["XIAOMI REDMI NOTE 15 PRO + 5G 8/256GB MARROM", 1],
  ["XIAOMI REDMI NOTE 15 PRO + 5G 8/256GB PRETO", 2],
  ["XIAOMI REDMI NOTE 17 8/256GB ROXO", 2],
  ["XIAOMI POCO X8 PRO 8/256GB BRANCO", 2],
  ["XIAOMI POCO X8 PRO MAX 12/512GB  BRANCO", 0],
  ["XIAOMI POCO X8 PRO MAX 12/512GB PRETO", 2],
  ["IPHONE 13  PRO MAX, 128GB VERDE SEMI NOVO", 0],
].map(([nome, estoque], i) => ({ id: i + 1, nome, estoque }));
const CATALOGO = E._indexar(SISTEMA);

/** "Preto:7 Azul:0" — o que a calculadora mostra, mais o produto escolhido. */
function resultado(nome) {
  const r = E._casar(nome, CATALOGO);
  return r.cores.map((c) => `${c.rotulo}:${c.produto ? c.produto.nome.replace(/\s+/g, " ") : "—"}`).join(" | ");
}

// Cada caso: [como chega colado da lista, como a IA devolve, o esperado].
const CASOS = [
  ["Moto G17 4/128gb  Roxo", "MOTOROLA MOTOG17 (4/128GB / ROXO)", "Roxo:MOTOROLA MOTO G17 4/128GB ROXO"],
  ["Moto G17 4/256gb  Azul Claro", "MOTOROLA MOTOG17 (4/256GB / AZUL CLARO)", "Azul:MOTOROLA MOTO G17 4/256GB AZUL CLARO"],
  ["Motorola Moto Edge 70 Fusion 5g 8/256gb  Verde", "MOTOROLA MOTOG EDGE 70 FUSION 5G (8/256GB / VERDE)", "Verde:MOTOROLA EDGE 70 FUSION 8/256GB VERDE"],
  ["Realme C75 5G 8/256gb  Preto/Dourado", "REALME C75 5G (8/256GB / PRETO, DOURADO)",
    "Preto:XIAOMI REALME C75 5G 8/256GB PRETO | Dourado:XIAOMI REALME C75 5G 8/256GB GOLD"],
  ["A17 4/128gb  Cinza", "SAMSUNG A17 (4/128GB / CINZA)", "Cinza:SAMSUNG GALAXY A17 4G 4/128GB CINZA"],
  ["A57 5g 8/256gb  Cinza/Lilas", "SAMSUNG A57 5G (8/256GB / CINZA, LILAS)",
    "Cinza:SAMSUNG GALAXY A57 5G 8/256GB CINZA | Lilás:SAMSUNG GALAXY A57 5G 8/256GB LILÁS"],
  ["S26 Ultra 5G 12/256gb  Branco", "SAMSUNG S26 ULTRA 5G (12/256GB / BRANCO)", "Branco:SAMSUNG GALAXY S26 ULTRA 12/256GB BRANCO"],
  ["Redmi 15c 4/256gb  Preto/Azul/Verde", "XIAOMI REDMI 15C (4/256GB / PRETO, AZUL, VERDE)",
    "Preto:XIAOMI REDMI 15C 4/256GB PRETO | Azul:XIAOMI REDMI 15C 4/256GB AZUL | Verde:XIAOMI REDMI 15C 4/256GB VERDE"],
  ["Note 17 8/256gb  Roxo", "XIAOMI NOTE 17 (8/256GB / ROXO)", "Roxo:XIAOMI REDMI NOTE 17 8/256GB ROXO"],
  ["Note 15 Pro 4G 8/256gb  Azul", "XIAOMI NOTE 15 PRO 4G (8/256GB / AZUL)", "Azul:XAIOMI REDMI NOTE 15 PRO 4G 8/256GB AZUL"],
  ["Note 15 Pro 5G 8/256gb  Preto", "XIAOMI NOTE 15 PRO 5G (8/256GB / PRETO)", "Preto:XIAOMI REDMI NOTE 15 PRO 5G 8/256GB PRETO"],
  ["Note 15 Pro Plus 5G 8/256gb  Marrom/Preto", "XIAOMI NOTE 15 PRO PLUS 5G (8/256GB / MARROM, PRETO)",
    "Marrom:XIAOMI REDMI NOTE 15 PRO + 5G 8/256GB MARROM | Preto:XIAOMI REDMI NOTE 15 PRO + 5G 8/256GB PRETO"],
  ["POCO X8 PRO 5G 8/256GB  Branco", "XIAOMI POCO X8 PRO 5G (8/256GB / BRANCO)", "Branco:XIAOMI POCO X8 PRO 8/256GB BRANCO"],
  ["POCO X8 PRO MAX 5G 12/512GB  Branco/Preto", "XIAOMI POCO X8 PRO MAX 5G (12/512GB / BRANCO, PRETO)",
    "Branco:XIAOMI POCO X8 PRO MAX 12/512GB BRANCO | Preto:XIAOMI POCO X8 PRO MAX 12/512GB PRETO"],
];

test("a lista colada e a processada pela IA chegam ao mesmo produto, cor por cor", () => {
  for (const [colada, ia, esperado] of CASOS) {
    assert.equal(resultado(colada), esperado, `colada: ${colada}`);
    assert.equal(resultado(ia), esperado, `IA: ${ia}`);
  }
});

test("aparelhos parecidos não se confundem", () => {
  // Realme C75 não é Poco C75 nem C75x; 5G prefere o 5G.
  assert.equal(resultado("Realme C75 5G 8/256gb Preto"), "Preto:XIAOMI REALME C75 5G 8/256GB PRETO");
  // S26 não é S26 Ultra; X8 Pro não é X8 Pro Max; Pro não é Pro+.
  assert.equal(resultado("S26 12/256gb Preto"), "Preto:SAMSUNG GALAXY S26 12/256GB PRETO");
  assert.equal(resultado("POCO X8 PRO 8/256GB Branco"), "Branco:XIAOMI POCO X8 PRO 8/256GB BRANCO");
  assert.equal(resultado("Note 15 Pro 5G 8/256gb Marrom"), "Marrom:—", "Pro 5G marrom não existe; o Pro+ marrom não serve");
  // iPhone 13 não é 13 Pro Max.
  assert.equal(E._casar("iPhone 13 128gb Verde", CATALOGO).modelo.length, 0);
});

test("capinha e película com o mesmo modelo no nome não contam como o aparelho", () => {
  const r = E._casar("A17 4/128gb Cinza", CATALOGO);
  assert.ok(r.modelo.every((p) => !/capinha|pelicula/i.test(p.nome)));
  // Mas quem procura a capinha acha a capinha.
  assert.equal(E._casar("Capinha A17 transparente", CATALOGO).modelo[0]?.nome, "CAPINHA SAMSUNG A17 TRANSPARENTE");
});

test("produto avulso que não é da loja: não acha, sem inventar", () => {
  assert.equal(E._casar("Capa silicone", CATALOGO).modelo.length, 0);
  assert.equal(E._casar("Fone Bluetooth", CATALOGO).modelo.length, 0);
});

// Eletrônicos e eletrodomésticos: o cadastro tem nome curto e a IA, nome de
// vitrine com ficha técnica entre parênteses. Nomes reais do catálogo.
const OUTROS = E._indexar([
  "PLAYSTATION 5 (SONY)", "ECHO DOT 5 ALEXA / AZUL", "ECHO DOT ALEXA/AZUL", "ECHO DOT ALEXA/PRETO",
  "AR CONDICIONADO ELGIN 12000 BTU 220V", "AR CONDICIONADO ELGIN 9000 BTUS", "AR CONDICIONADO PHILCO 9.000 BTU/220V",
  "SMART TV PHILCO 50\" QLED 4K UHD", "AR CONDICIONADO PORTATIL HISENSE", "AR CONDICIONADO HISENSE 12000 INVERTER",
  "AR CONDICIONADO SPLIT AGRATTO 12.00 220V", "VENTILADOR DE COLUNA ELECTROLUX", "AR CONDICIONADO SPLIT  ELECTROLUX  INVERTER 12000 BTUS",
  "SOUNDBAR SAMSUNG B400F", "CAIXA DE SOM SOUNDBAR SAMSUNG HW-B450F", "BOOMBOX AIWA PLUS",
  "RELÓGIO AMAZFIT BIP 5 PRETO", "RELÓGIO AMAZFIT BIP 6 AZUL/PRETO", "SAMSUNG GALAY BUDS 3 FE - PRETO",
  "FONE BLUETOOTH GOLD MODELO FN-BX3", "RELÓGIO SMARTWATC KABUM  PRETO", "SAMSUNG GALAXY TAB S10 LITE 6/128GB CINZA",
].map((nome, i) => ({ id: 100 + i, nome, estoque: 1 })));

function nomeAchado(nome) {
  const r = E._casar(nome, OUTROS);
  return r.cores.map((c) => (c.produto ? c.produto.nome.replace(/\s+/g, " ") : "—")).join(" | ");
}

test("eletrônicos pela IA: acha pelo que importa (marca, número, BTU), não pela ficha técnica", () => {
  const casos = [
    ["PLAYSTATION 5 (EDICAO DIGITAL/825GB/1 CONTROLE/BRANCO)", "PLAYSTATION 5 (SONY)"],
    ["AR CONDICIONADO SPLIT ELGIN ECO INVERTER II WIFI (12000 BTUS/FRIO/220V)", "AR CONDICIONADO ELGIN 12000 BTU 220V"],
    ["AR CONDICIONADO SPLIT HI WALL ECO INVERTER PHILCO (9000 BTUS/FRIO/R32)", "AR CONDICIONADO PHILCO 9.000 BTU/220V"],
    ["AR CONDICIONADO PORTATIL HISENSE WIFI (12000 BTUS/127V)", "AR CONDICIONADO PORTATIL HISENSE"],
    ["AR CONDICIONADO SPLIT HI WALL AGRATTO ZEN TOP INVERTER (12000 BTUS/FRIO/R32)", "AR CONDICIONADO SPLIT AGRATTO 12.00 220V"],
    ["VENTILADOR ELECTROLUX (COLUNA OU MESA/3 MODOS DE ALTURA/40CM/6 PAS/PRETO)", "VENTILADOR DE COLUNA ELECTROLUX"],
    ["AR CONDICIONADO SPLIT ELECTROLUX INVERTER (12000 BTUS/COLOR ADAPT/FRIO)", "AR CONDICIONADO SPLIT ELECTROLUX INVERTER 12000 BTUS"],
    ["SOUND BAR SAMSUNG HWB400F (2.0 CANAIS/SUBWOOFER INTEGRADO)", "SOUNDBAR SAMSUNG B400F"],
    ["SOUND BAR SAMSUNG HWB450F (2.1 CANAIS/300W)", "CAIXA DE SOM SOUNDBAR SAMSUNG HW-B450F"],
    ["CAIXA DE SOM BOOMBOX AIWA AWSBBS01B (200W RMS/BLUETOOTH/PRETO)", "BOOMBOX AIWA PLUS"],
    ["SMARTWATCH XIAOMI AMAZFIT BIP 6 (PRETO)", "RELÓGIO AMAZFIT BIP 6 AZUL/PRETO"],
    ["SAMSUNG GALAXY BUDS3 FE (PRETO)", "SAMSUNG GALAY BUDS 3 FE - PRETO"],
    ["FONE BLUETOOTH AGOLD BT 5.4 FN BX3 (TWS/BRANCO)", "FONE BLUETOOTH GOLD MODELO FN-BX3"],
    ["SMARTWATCH KABUM! SMART 700 (PRETO/PULSEIRA EXTRA AZUL ESCURO)", "RELÓGIO SMARTWATC KABUM PRETO"],
    ["TABLET SAMSUNG GALAXY TAB S10 LITE (128GB/TELA 10.9\"/WIFI/COM S PEN/CINZA)", "SAMSUNG GALAXY TAB S10 LITE 6/128GB CINZA"],
  ];
  for (const [lista, esperado] of casos) assert.equal(nomeAchado(lista), esperado, lista);
});

test("eletrônicos: tipo, número e BTU diferentes não casam", () => {
  // Ar-condicionado Philco nunca vira TV Philco; ventilador nunca vira ar.
  assert.doesNotMatch(nomeAchado("AR CONDICIONADO PHILCO (9000 BTUS)"), /SMART TV/);
  assert.doesNotMatch(nomeAchado("VENTILADOR ELECTROLUX"), /AR CONDICIONADO/);
  // Bip 5 não é Bip 6; Elgin 9000 não é Elgin 12000; "5" do PlayStation não é o Echo Dot 5.
  assert.equal(nomeAchado("SMARTWATCH AMAZFIT BIP 5 (PRETO)"), "RELÓGIO AMAZFIT BIP 5 PRETO");
  assert.equal(nomeAchado("AR CONDICIONADO ELGIN (9000 BTUS)"), "AR CONDICIONADO ELGIN 9000 BTUS");
  assert.doesNotMatch(nomeAchado("PLAYSTATION 5"), /ECHO/);
});
