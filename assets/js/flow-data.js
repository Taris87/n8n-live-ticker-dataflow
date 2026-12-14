/*
 * Datenmodell des Workflows: Nodes, Verbindungen und Szenarien.
 * Alle Inhalte sind fiktive Beispieldaten. Hosts, Zugangsdaten und Namen sind entfernt.
 */
(function () {
  'use strict';

  /* ---------- Beispieldaten (fiktiv) ---------- */

  var AUTHOR = 'Alex Beispiel';
  var MSG = 'api anbindung kundenportal fertig, tests gruen. heute live geschaltet';
  var AI = 'Die API-Anbindung des Kundenportals ist fertig, erfolgreich getestet und seit heute live.';
  var AI_JSON = JSON.stringify({ msg_org: MSG, msg_ai: AI });
  var AI_BAD = 'Hier ist die überarbeitete Version: ' + AI;
  var HIDDEN = '•••••••• (entfernt)';

  /* ---------- Code aus dem Workflow (unverändert übernommen) ---------- */

  var CODE_SPLITTER = [
    'const out = [];',
    '',
    'for (const item of $input.all()) {',
    '  const data = item.json?.body;',
    '',
    '  if (data.author) out.push({ json: { author: data.author } });',
    '  if (data.msg_org) out.push({ json: { msg_org: data.msg_org } });',
    '}',
    '',
    'return out;'
  ].join('\n');

  var CODE_CONSOLIDATE = [
    '// Konsolidiert autor + output zu EINEM Item (fehlertolerant)',
    'const items = $input.all();',
    '',
    '// Erstes sinnvolles Vorkommen aus allen Items holen',
    'const pick = (arr, key) => arr',
    '  .map(i => i.json?.[key])',
    '  .flat()',
    '  .filter(v => v !== undefined && v !== null && v !== "")[0];',
    '',
    'const author = pick(items, \'author\') || "";',
    'const outputRaw = pick(items, \'output\');',
    '',
    'return [{ json: { author, output: outputRaw ?? "" } }];'
  ].join('\n');

  var CODE_VALIDATOR = [
    '// Läuft einmal pro Item',
    'let author = Array.isArray($json.author) ? $json.author[0] : $json.author;',
    'let outputStr = Array.isArray($json.output) ? $json.output[0] : $json.output;',
    '',
    'let parsed = {};',
    'try {',
    '  parsed = typeof outputStr === \'string\' ? JSON.parse(outputStr) : (outputStr ?? {});',
    '} catch (e) {',
    '  return { error: \'Parse error\', details: String(e), output: outputStr, author: author };',
    '}',
    '',
    'return {',
    '  author: author ?? "",',
    '  org_msg: parsed?.msg_org ?? "",',
    '  ai_msg: parsed?.msg_ai ?? ""',
    '};'
  ].join('\n');

  var PROMPT_SUMMARY = [
    'Rolle: freundlicher Liveticker-Texte-Schreiber',
    '',
    'Eingabe:  { "msg_org": "<String>" }',
    'Ausgabe:  { "msg_org": "<unverändert>", "msg_ai": "<bearbeitet>" }',
    '',
    'Regeln (Auszug):',
    '• msg_org 1:1 übernehmen',
    '• msg_ai: Deutsch, ein Satz, max. 250 Zeichen',
    '• Kernthema, Zweck/Nutzen, ggf. Datum oder Stand',
    '• Tippfehler und Wiederholungen entfernen',
    '• keine neuen Fakten, nichts verfälschen',
    '• sachlich, neutral, freundlich',
    '• keine politischen, religiösen oder persönlichen Themen',
    '• Namen und Initialen unverändert übernehmen',
    '• kein Text außerhalb des JSON',
    '',
    'Sonderfall: msg_org fehlt oder leer',
    '→ { "msg_org": null, "msg_ai": "" }'
  ].join('\n');

  /* ---------- Nodes ---------- */
  // col/row bestimmen die Position im Diagramm, row "sat" = Unterknoten des KI-Agenten.

  var nodes = [
    {
      id: 'source', col: 0, row: 0, ext: true, icon: 'clock',
      label: 'Zeiterfassung', sub: 'Quellsystem',
      info: {
        title: 'Zeiterfassung (externes System)',
        text: 'Mitarbeitende erfassen hier ihre Tätigkeiten als kurze Freitexte. Bei jedem neuen Eintrag sendet das System automatisch einen HTTP-POST an den Webhook des Workflows.',
        meta: [['Typ', 'Externes Quellsystem'], ['Übergabe', 'HTTP POST, JSON']],
        dataTitle: 'Gesendete Felder',
        data: { author: '<Name der erfassenden Person>', msg_org: '<Tätigkeit als Freitext>' }
      }
    },
    {
      id: 'manual', col: 0, row: -1, icon: 'play',
      label: 'Manueller Start', sub: 'Trigger',
      info: {
        title: 'Manueller Trigger',
        text: 'Startet den Workflow per Klick im n8n-Editor. Zusammen mit dem Testdaten-Node lässt sich der komplette Ablauf ohne das Quellsystem durchspielen.',
        meta: [['Node', 'Manual Trigger'], ['Zweck', 'Entwicklung und Tests']],
        dataTitle: 'Ausgabe', data: [{}]
      }
    },
    {
      id: 'testdata', col: 1, row: -1, icon: 'edit',
      label: 'Testdaten', sub: 'Set · raw',
      info: {
        title: 'Testdaten (Set-Node)',
        text: 'Liefert einen vollständigen Beispiel-Request mit Headern und Body – so, wie er vom Webhook kommen würde. Damit verhält sich der restliche Workflow im Test genauso wie im Echtbetrieb.',
        meta: [['Node', 'Set (Modus: raw JSON)'], ['Ausgabe', '1 Item']],
        dataTitle: 'Beispiel-Request (bereinigt)',
        data: { headers: { 'content-type': 'application/json', authorization: HIDDEN }, params: {}, query: {}, body: { author: AUTHOR, msg_org: MSG }, executionMode: 'test' }
      }
    },
    {
      id: 'webhook', col: 1, row: 0, icon: 'webhook',
      label: 'Webhook', sub: 'POST · Basic Auth',
      info: {
        title: 'Webhook',
        text: 'Einstiegspunkt im Echtbetrieb. Nimmt die Einträge per POST entgegen und prüft die Zugangsdaten per Basic Auth. Bei einem Fehler wird nicht abgebrochen, sondern der Fehlerausgang genutzt.',
        meta: [['Methode', 'POST'], ['Pfad', '/webhook/live_ticker'], ['Auth', 'Basic Auth'], ['Bei Fehler', 'Fehlerausgang (continueErrorOutput)'], ['Wiederholung', 'aktiv, 3 s Pause']],
        dataTitle: 'Konfiguration',
        data: { httpMethod: 'POST', path: 'live_ticker', authentication: 'basicAuth', onError: 'continueErrorOutput', retryOnFail: true, waitBetweenTries: 3000 }
      }
    },
    {
      id: 'hookmail', col: 2, row: 1, icon: 'mail',
      label: 'Fehler-Mail', sub: 'Webhook',
      info: {
        title: 'Benachrichtigung bei Webhook-Fehler',
        text: 'Wird ausgelöst, wenn der Webhook den Request nicht verarbeiten kann. So fällt ein Problem am Eingang sofort auf.',
        meta: [['Node', 'Send Email (SMTP)'], ['Empfänger', 'verantwortliche Person'], ['Betreff', 'n8n Workflow (LiveTicker Webhook)']],
        dataTitle: 'E-Mail', data: { to: '<Administrator>', subject: 'n8n Workflow (LiveTicker Webhook)' }
      }
    },
    {
      id: 'hookstop', col: 3, row: 1, icon: 'stop', stop: true,
      label: 'Abbruch', sub: 'Stop and Error',
      info: {
        title: 'Stop and Error (Webhook)',
        text: 'Beendet die Ausführung bewusst mit Fehlerstatus, damit der Lauf im Ausführungsprotokoll von n8n als fehlgeschlagen erscheint.',
        meta: [['Node', 'Stop and Error']],
        dataTitle: 'Fehlermeldung', data: { errorMessage: 'Workflow (LIveTicker) wurde nicht gestartet!' }
      }
    },
    {
      id: 'splitter', col: 2, row: 0, icon: 'code',
      label: 'Splitter', sub: 'Code · JS',
      info: {
        title: 'Splitter (Code-Node)',
        text: 'Zerlegt den Request-Body in einzelne Items: eins mit dem Autor, eins mit dem Originaltext. Leere Felder erzeugen kein Item.',
        meta: [['Node', 'Code (JavaScript)'], ['Modus', 'einmal für alle Items']],
        dataTitle: 'JavaScript', code: CODE_SPLITTER
      }
    },
    {
      id: 'ifmsg', col: 3, row: 0, icon: 'branch',
      label: 'Text vorhanden?', sub: 'If',
      info: {
        title: 'If: Objekt vorhanden und nicht leer',
        text: 'Prüft für jedes Item, ob ein nicht-leerer Text im Feld msg_org steht. true führt zum KI-Agenten, false (das Autor-Item) direkt zum Merge.',
        meta: [['Bedingung', 'msg_org.trim().length > 0'], ['true', 'KI-Agent'], ['false', 'Merge, Eingang 2']],
        dataTitle: 'Bedingung', code: "{{ ($json.msg_org ?? '').trim().length }}  >  0"
      }
    },
    {
      id: 'agent', col: 4, row: -1, icon: 'ai',
      label: 'KI-Agent', sub: 'AI Format Agent',
      info: {
        title: 'KI-Agent (AI Format Agent)',
        text: 'Formuliert den Rohtext mit einem lokal betriebenen Sprachmodell zu einem verständlichen Satz um. Der System-Prompt legt Stil, Länge und ein striktes JSON-Ausgabeformat fest.',
        meta: [['Eingabe', '$json.msg_org'], ['Modell', 'gpt-oss:20b über Ollama'], ['Wiederholung', '2 Versuche, 3 s Pause']],
        dataTitle: 'System-Prompt (zusammengefasst)', code: PROMPT_SUMMARY
      }
    },
    {
      id: 'model', sat: true, col: 4, dx: -46, row: 'sat', icon: 'chip', side: 'left',
      label: 'Ollama', sub: 'gpt-oss:20b',
      info: {
        title: 'Sprachmodell: Ollama',
        text: 'Das Modell gpt-oss:20b läuft lokal über Ollama. Texte verlassen damit nicht die eigene Infrastruktur, es fallen keine Cloud-Tokens an.',
        meta: [['Node', 'Ollama Chat Model'], ['Modell', 'gpt-oss:20b'], ['Betrieb', 'lokal / on-premises']],
        dataTitle: 'Konfiguration', data: { model: 'gpt-oss:20b', options: {} }
      }
    },
    {
      id: 'memory', sat: true, col: 4, dx: 46, row: 'sat', icon: 'history', side: 'right',
      label: 'Memory', sub: 'Fenster: 2',
      info: {
        title: 'Kurzzeit-Gedächtnis',
        text: 'Ein Window-Buffer-Memory hält die letzten zwei Nachrichten als Kontext vor, damit die Formulierungen über mehrere Einträge hinweg einheitlich bleiben.',
        meta: [['Node', 'Window Buffer Memory'], ['Kontextfenster', '2'], ['Session-Key', 'msg_org']],
        dataTitle: 'Konfiguration', data: { sessionIdType: 'customKey', sessionKey: "{{ $('If Object exist and not empty').item.json.msg_org }}", contextWindowLength: 2 }
      }
    },
    {
      id: 'merge', col: 5, row: 0, icon: 'merge',
      label: 'Merge', sub: 'append',
      info: {
        title: 'Merge',
        text: 'Führt die beiden Zweige wieder zusammen: Eingang 1 bringt die KI-Ausgabe, Eingang 2 das Autor-Item. Die Items werden aneinandergehängt.',
        meta: [['Node', 'Merge'], ['Modus', 'append'], ['Eingang 1', 'KI-Agent'], ['Eingang 2', 'If (false)']],
        dataTitle: 'Ausgabe-Schema', data: [{ output: '<KI-Antwort als JSON-String>' }, { author: '<Name>' }]
      }
    },
    {
      id: 'consolidate', col: 6, row: 0, icon: 'layers',
      label: 'Konsolidieren', sub: 'Code · JS',
      info: {
        title: 'Konsolidieren (Code-Node)',
        text: 'Sammelt aus allen Items den ersten sinnvollen Wert für author und output und gibt genau ein Item weiter. Fehlende Werte werden zu leeren Strings statt zu Fehlern.',
        meta: [['Node', 'Code (JavaScript)'], ['Ausgabe', '1 Item']],
        dataTitle: 'JavaScript', code: CODE_CONSOLIDATE
      }
    },
    {
      id: 'validator', col: 7, row: 0, icon: 'shield',
      label: 'JSON-Validator', sub: 'Code · JS',
      info: {
        title: 'JSON-Validator und Pre-Parser',
        text: 'Parst die KI-Antwort. Bei Erfolg entstehen die Felder org_msg und ai_msg. Ist die Antwort kein gültiges JSON, wird ein error-Feld gesetzt, statt den Workflow abstürzen zu lassen.',
        meta: [['Node', 'Code (JavaScript)'], ['Modus', 'einmal pro Item']],
        dataTitle: 'JavaScript', code: CODE_VALIDATOR
      }
    },
    {
      id: 'ifcheck', col: 8, row: 0, icon: 'branch',
      label: 'Fehler / leer?', sub: 'If',
      info: {
        title: 'If: Fehler oder leer',
        text: 'Letzte Kontrolle vor dem Speichern. Sobald eine Bedingung zutrifft (ODER-Verknüpfung), geht der Datensatz in den Fehlerzweig.',
        meta: [['Bedingung 1', 'Fehlerfeld error'], ['Bedingung 2', 'ai_msg ist leer'], ['Bedingung 3', 'author ist leer'], ['true', 'Warn-Mail'], ['false', 'DB-POST']],
        dataTitle: 'Bedingungen (ODER)',
        code: "{{ $json.error ?? '' }}                    Fehlerfeld\n{{ ($json.ai_msg ?? '').trim().length }}  == 0\n{{ ($json.author ?? '').trim().length }}  == 0"
      }
    },
    {
      id: 'warnmail', col: 9, row: -1, icon: 'mail',
      label: 'Warn-Mail', sub: 'SMTP',
      info: {
        title: 'Warn-Mail bei unvollständigen Daten',
        text: 'Informiert die verantwortliche Person über einen Datensatz, der nicht gespeichert wird – mit Autor, Original- und KI-Text zur schnellen Prüfung.',
        meta: [['Node', 'Send Email (SMTP)'], ['Format', 'Text'], ['Betreff', 'n8n workflow (LiveTicker)']],
        dataTitle: 'Mail-Vorlage', text_data: 'Liveticker Daten unvollständig:\n\nAuthor:  {{ $json.author }}\nOrg.Msg: {{ $json.org_msg }}\nAI.Msg: {{ $json.ai_msg }}'
      }
    },
    {
      id: 'stop', col: 10, row: -1, icon: 'stop', stop: true,
      label: 'Abbruch', sub: 'Stop and Error',
      info: {
        title: 'Stop and Error',
        text: 'Beendet die Ausführung nach dem Mailversand mit Fehlerstatus. Es wird nichts gespeichert.',
        meta: [['Node', 'Stop and Error'], ['Fehlertyp', 'errorObject']],
        dataTitle: 'Ergebnis', data: { status: 'error', gespeichert: false }
      }
    },
    {
      id: 'post', col: 9, row: 0, icon: 'globe',
      label: 'DB-POST', sub: 'HTTP · Basic Auth',
      info: {
        title: 'DB-POST (HTTP Request)',
        text: 'Übergibt den geprüften Datensatz an einen Endpunkt der Website, der ihn in der Datenbank ablegt. Auch dieser Aufruf ist per Basic Auth abgesichert.',
        meta: [['Methode', 'POST'], ['Format', 'application/x-www-form-urlencoded'], ['Auth', 'Basic Auth'], ['Ziel', 'Endpunkt der Website (entfernt)']],
        dataTitle: 'Body-Parameter',
        data: { autor: '{{ $json.author }}', message_org: '{{ $json.org_msg }}', message: '{{ $json.ai_msg }}' }
      }
    },
    {
      id: 'db', col: 10, row: 0, ext: true, icon: 'db',
      label: 'Datenbank', sub: 'MySQL',
      info: {
        title: 'MySQL-Datenbank (Website)',
        text: 'Die Website speichert Originaltext, aufbereiteten Text und Autor strukturiert in ihrer MySQL-Datenbank. Sie ist die Grundlage für den Live-Ticker.',
        meta: [['Typ', 'Externes System'], ['Datenbank', 'MySQL']],
        dataTitle: 'Übergebene Felder', data: { autor: '…', message_org: '…', message: '…' }
      }
    },
    {
      id: 'ticker', col: 11, row: 0, ext: true, icon: 'ticker',
      label: 'Live-Ticker', sub: 'Website',
      info: {
        title: 'Live-Ticker auf der Website',
        text: 'Die Website liest die gespeicherten Einträge und zeigt die aufbereiteten Texte als laufenden Ticker an.',
        meta: [['Typ', 'Externes System'], ['Quelle', 'MySQL-Datenbank']],
        dataTitle: 'Vorschau', ticker: { text: AI, author: AUTHOR }
      }
    }
  ];

  /* ---------- Verbindungen ---------- */
  // fromPort/toPort: -1 = oberer, 0 = mittlerer, 1 = unterer Anschluss.

  var edges = [
    { id: 'e_src_hook', from: 'source', to: 'webhook' },
    { id: 'e_man_test', from: 'manual', to: 'testdata', kind: 'test' },
    { id: 'e_test_split', from: 'testdata', to: 'splitter', kind: 'test' },
    { id: 'e_hook_split', from: 'webhook', to: 'splitter', fromPort: -1 },
    { id: 'e_hook_err', from: 'webhook', to: 'hookmail', fromPort: 1, kind: 'error', label: 'Fehler' },
    { id: 'e_hookmail_stop', from: 'hookmail', to: 'hookstop', kind: 'error' },
    { id: 'e_split_if', from: 'splitter', to: 'ifmsg' },
    { id: 'e_if_agent', from: 'ifmsg', to: 'agent', fromPort: -1, label: 'true' },
    { id: 'e_if_merge', from: 'ifmsg', to: 'merge', fromPort: 1, toPort: 1, label: 'false' },
    { id: 'e_agent_merge', from: 'agent', to: 'merge', toPort: -1 },
    { id: 'e_model', from: 'model', to: 'agent', kind: 'sub', toX: -12 },
    { id: 'e_memory', from: 'memory', to: 'agent', kind: 'sub', toX: 12 },
    { id: 'e_merge_cons', from: 'merge', to: 'consolidate' },
    { id: 'e_cons_val', from: 'consolidate', to: 'validator' },
    { id: 'e_val_check', from: 'validator', to: 'ifcheck' },
    { id: 'e_check_mail', from: 'ifcheck', to: 'warnmail', fromPort: -1, kind: 'error', label: 'true' },
    { id: 'e_check_post', from: 'ifcheck', to: 'post', fromPort: 1, label: 'false' },
    { id: 'e_mail_stop', from: 'warnmail', to: 'stop', kind: 'error' },
    { id: 'e_post_db', from: 'post', to: 'db' },
    { id: 'e_db_ticker', from: 'db', to: 'ticker' }
  ];

  /* ---------- Bausteine für Szenarien ---------- */

  function stepSource(body, text) {
    return {
      node: 'source',
      title: 'Ein Eintrag wird erfasst',
      text: text || 'Eine Person aus dem Team trägt eine erledigte Tätigkeit in die Zeiterfassung ein – kurz, kleingeschrieben, ohne Rücksicht auf Stil. Genau so landet der Text später im Workflow.',
      dataTitle: 'Eintrag in der Zeiterfassung',
      data: body
    };
  }

  function stepWebhook(body, text) {
    return {
      node: 'webhook',
      moves: [{ edge: 'e_src_hook', type: 'req' }],
      title: 'Der Webhook empfängt den Request',
      text: text || 'Das Quellsystem schickt den Eintrag per HTTP-POST an den n8n-Webhook. Ohne gültige Basic-Auth-Zugangsdaten wird die Anfrage abgewiesen.',
      meta: [['Endpunkt', 'POST /webhook/live_ticker'], ['Auth', 'Basic Auth']],
      dataTitle: 'Eingehender Request',
      data: { method: 'POST', path: '/webhook/live_ticker', headers: { 'content-type': 'application/json', authorization: HIDDEN }, body: body }
    };
  }

  function stepSplitter(items, text) {
    return {
      node: 'splitter',
      moves: [{ edge: 'e_hook_split', type: 'req' }],
      title: 'Der Splitter zerlegt den Body',
      text: text || 'Ein Code-Node liest den Body und macht daraus zwei getrennte Items: eins mit dem Autor, eins mit dem Originaltext. So kann der Text allein zur KI, der Name bleibt außen vor.',
      meta: [['Node', 'Code (JavaScript)'], ['Ausgabe', items.length + (items.length === 1 ? ' Item' : ' Items')]],
      dataTitle: 'Ausgabe: ' + items.length + (items.length === 1 ? ' Item' : ' Items'),
      data: items
    };
  }

  function stepIf(withAuthor) {
    var moves = [{ edge: 'e_split_if', type: 'msg' }];
    var data = [{ item: 'msg_org', 'msg_org.trim().length > 0': true, weiter: 'KI-Agent (true)' }];
    if (withAuthor) {
      moves.unshift({ edge: 'e_split_if', type: 'author' });
      data.unshift({ item: 'author', 'msg_org.trim().length > 0': false, weiter: 'Merge, Eingang 2 (false)' });
    }
    return {
      node: 'ifmsg',
      moves: moves,
      title: 'Welche Items brauchen die KI?',
      text: withAuthor
        ? 'Die If-Abfrage prüft jedes Item auf einen nicht-leeren Text. Das Text-Item geht in den true-Zweig zur KI, das Autor-Item im false-Zweig direkt weiter zum Merge.'
        : 'Die If-Abfrage prüft das einzige Item. Es enthält Text und geht deshalb in den true-Zweig zur KI. Der false-Zweig bleibt leer.',
      meta: [['Bedingung', 'msg_org.trim().length > 0']],
      dataTitle: 'Auswertung je Item',
      data: data
    };
  }

  function stepAgent(withAuthor) {
    var moves = [{ edge: 'e_if_agent', type: 'msg' }];
    if (withAuthor) moves.push({ edge: 'e_if_merge', type: 'author' });
    return {
      node: 'agent',
      moves: moves,
      subs: ['e_model', 'e_memory'],
      title: 'Die lokale KI formuliert um',
      text: 'Der KI-Agent schickt nur den Rohtext an das Sprachmodell gpt-oss:20b, das lokal über Ollama läuft. Der System-Prompt verlangt einen sachlichen Satz auf Deutsch mit höchstens 250 Zeichen – zurückgegeben als JSON.' + (withAuthor ? ' Parallel wartet das Autor-Item am Merge.' : ''),
      meta: [['Modell', 'gpt-oss:20b (Ollama, lokal)'], ['Memory', 'Kontextfenster 2'], ['Retry', '2 Versuche']],
      dataTitle: 'Eingabe an das Modell',
      data: { msg_org: MSG }
    };
  }

  function stepMerge(output, withAuthor) {
    var data = [{ output: output }];
    if (withAuthor) data.push({ author: AUTHOR });
    return {
      node: 'merge',
      park: withAuthor ? [{ edge: 'e_if_merge', type: 'author' }] : [],
      moves: [{ edge: 'e_agent_merge', type: 'ai' }],
      title: 'Beide Zweige laufen zusammen',
      text: withAuthor
        ? 'Die KI liefert ihre Antwort als JSON-String. Der Merge-Node hängt die KI-Ausgabe (Eingang 1) und das Autor-Item (Eingang 2) aneinander.'
        : 'Die KI liefert ihre Antwort als JSON-String. Am zweiten Eingang kommt nichts an, der Merge gibt nur die KI-Ausgabe weiter.',
      meta: [['Modus', 'append']],
      dataTitle: 'Ausgabe: ' + data.length + (data.length === 1 ? ' Item' : ' Items'),
      data: data
    };
  }

  function stepConsolidate(author, output) {
    return {
      node: 'consolidate',
      moves: [{ edge: 'e_merge_cons', type: 'ai', label: 'Items' }],
      title: 'Aus mehreren Items wird eins',
      text: 'Ein zweiter Code-Node sucht in allen Items den ersten sinnvollen Wert für author und output und baut daraus genau ein Item.' + (author ? '' : ' Weil kein Autor vorhanden ist, bleibt das Feld ein leerer String.'),
      meta: [['Node', 'Code (JavaScript)']],
      dataTitle: 'Ausgabe: 1 Item',
      data: { author: author, output: output }
    };
  }

  function stepValidator(data, text) {
    return {
      node: 'validator',
      moves: [{ edge: 'e_cons_val', type: 'ai', label: 'Item' }],
      title: 'Ist die KI-Antwort gültiges JSON?',
      text: text,
      meta: [['Node', 'Code (JavaScript)'], ['Methode', 'JSON.parse mit try/catch']],
      dataTitle: 'Ergebnis',
      data: data
    };
  }

  function stepCheck(ok, result, reason) {
    return {
      node: 'ifcheck',
      moves: [{ edge: 'e_val_check', type: ok ? 'ai' : 'err', label: 'Item' }],
      tone: ok ? 'ok' : 'warn',
      title: ok ? 'Alles vollständig – weiter zum Speichern' : 'Datensatz unvollständig',
      text: ok
        ? 'Letzte Kontrolle: Es gibt keinen Fehler, ai_msg und author sind gefüllt. Der Datensatz geht in den false-Zweig zur Speicherung.'
        : 'Letzte Kontrolle vor dem Speichern: ' + reason + ' Mindestens eine Bedingung trifft zu, der Datensatz geht in den true-Zweig.',
      meta: [['Verknüpfung', 'ODER'], ['Ergebnis', ok ? 'false → DB-POST' : 'true → Warn-Mail']],
      dataTitle: 'Prüfung',
      data: result
    };
  }

  function stepWarnMail(author, org, ai) {
    return {
      node: 'warnmail', tone: 'error',
      moves: [{ edge: 'e_check_mail', type: 'err' }],
      title: 'Warn-Mail an die verantwortliche Person',
      text: 'Statt einen unvollständigen Eintrag im Live-Ticker zu veröffentlichen, verschickt der Workflow eine Mail mit allen verfügbaren Werten zur Prüfung.',
      meta: [['An', 'verantwortliche Person'], ['Betreff', 'n8n workflow (LiveTicker)']],
      dataTitle: 'E-Mail (Text)',
      text_data: 'Liveticker Daten unvollständig:\n\nAuthor:  ' + author + '\nOrg.Msg: ' + org + '\nAI.Msg: ' + ai
    };
  }

  function stepStop() {
    return {
      node: 'stop', tone: 'error',
      moves: [{ edge: 'e_mail_stop', type: 'err' }],
      title: 'Kontrollierter Abbruch',
      text: 'Stop and Error beendet die Ausführung mit Fehlerstatus. Es wird nichts gespeichert, und der Lauf ist im Ausführungsprotokoll von n8n als fehlgeschlagen markiert.',
      dataTitle: 'Ergebnis',
      data: { status: 'error', gespeichert: false, liveTicker: 'unverändert' }
    };
  }

  /* ---------- Szenarien ---------- */

  var BODY = { author: AUTHOR, msg_org: MSG };
  var BODY_NO_AUTHOR = { author: '', msg_org: MSG };

  var scenarios = [
    {
      id: 'ok',
      label: 'Erfolgreicher Eintrag',
      color: 'var(--teal)',
      steps: [
        stepSource(BODY),
        stepWebhook(BODY),
        stepSplitter([{ author: AUTHOR }, { msg_org: MSG }]),
        stepIf(true),
        stepAgent(true),
        stepMerge(AI_JSON, true),
        stepConsolidate(AUTHOR, AI_JSON),
        stepValidator({ author: AUTHOR, org_msg: MSG, ai_msg: AI }, 'Der Validator parst die KI-Antwort. Das klappt: Aus dem String werden die Felder org_msg (Original) und ai_msg (aufbereitet).'),
        stepCheck(true, { error: null, 'ai_msg leer': false, 'author leer': false }),
        {
          node: 'post',
          moves: [{ edge: 'e_check_post', type: 'ai', label: 'Item' }],
          title: 'Übergabe an die Website',
          text: 'Ein HTTP-Request schickt den Datensatz formularkodiert an einen Endpunkt der Website. Auch dieser Aufruf ist per Basic Auth abgesichert.',
          meta: [['Methode', 'POST'], ['Format', 'x-www-form-urlencoded'], ['Auth', 'Basic Auth']],
          dataTitle: 'HTTP-Request',
          data: { method: 'POST', url: 'https://‹website›/‹endpunkt›', authorization: HIDDEN, body: { autor: AUTHOR, message_org: MSG, message: AI } }
        },
        {
          node: 'db',
          moves: [{ edge: 'e_post_db', type: 'ai', label: 'Datensatz' }],
          title: 'Strukturiert gespeichert',
          text: 'Die Website legt den Eintrag in ihrer MySQL-Datenbank ab. Originaltext und aufbereiteter Text bleiben gemeinsam erhalten und lassen sich jederzeit vergleichen.',
          meta: [['Datenbank', 'MySQL']],
          dataTitle: 'Gespeicherte Felder',
          data: { autor: AUTHOR, message_org: MSG, message: AI }
        },
        {
          node: 'ticker', tone: 'ok',
          moves: [{ edge: 'e_db_ticker', type: 'ai', label: 'Meldung' }],
          title: 'Die Meldung erscheint im Live-Ticker',
          text: 'Die Website zeigt den aufbereiteten Text im Live-Ticker an. Vom Eintrag bis zur Veröffentlichung war kein manueller Schritt nötig.',
          dataTitle: 'Live-Ticker (Vorschau)',
          ticker: { text: AI, author: AUTHOR }
        }
      ]
    },
    {
      id: 'noauthor',
      label: 'Autor fehlt',
      color: 'var(--amber)',
      steps: [
        stepSource(BODY_NO_AUTHOR, 'Der Eintrag kommt ohne Autor an, zum Beispiel weil das Feld im Quellsystem leer geblieben ist. Der Text selbst ist vorhanden.'),
        stepWebhook(BODY_NO_AUTHOR),
        stepSplitter([{ msg_org: MSG }], 'Der Splitter erzeugt nur Items für Felder mit Inhalt. Ohne Autor entsteht hier nur ein einziges Item mit dem Originaltext.'),
        stepIf(false),
        stepAgent(false),
        stepMerge(AI_JSON, false),
        stepConsolidate('', AI_JSON),
        stepValidator({ author: '', org_msg: MSG, ai_msg: AI }, 'Die KI-Antwort ist gültiges JSON und wird sauber geparst. Das Feld author ist aber leer.'),
        stepCheck(false, { error: null, 'ai_msg leer': false, 'author leer': true }, 'Das Feld author ist leer.'),
        stepWarnMail('', MSG, AI),
        stepStop()
      ]
    },
    {
      id: 'badjson',
      label: 'KI-Antwort ungültig',
      color: 'var(--coral)',
      steps: [
        stepSource(BODY),
        stepWebhook(BODY),
        stepSplitter([{ author: AUTHOR }, { msg_org: MSG }]),
        stepIf(true),
        stepAgent(true),
        (function () {
          var s = stepMerge(AI_BAD, true);
          s.text = 'Das Modell hält sich diesmal nicht an das Format und schreibt einen Satz vor die eigentliche Antwort. Der Merge führt trotzdem beide Zweige zusammen.';
          return s;
        })(),
        stepConsolidate(AUTHOR, AI_BAD),
        stepValidator(
          { error: 'Parse error', details: 'SyntaxError: Unexpected token \'H\', "Hier ist d"... is not valid JSON', output: AI_BAD, author: AUTHOR },
          'JSON.parse scheitert, weil die Antwort mit Fließtext beginnt. Der Validator fängt den Fehler ab und gibt ein Objekt mit error und details zurück, statt den Workflow abstürzen zu lassen.'
        ),
        stepCheck(false, { error: 'Parse error', 'ai_msg leer': true, 'author leer': false }, 'Wegen des Parse-Fehlers gibt es kein ai_msg.'),
        stepWarnMail(AUTHOR, '', ''),
        stepStop()
      ]
    },
    {
      id: 'webhookerr',
      label: 'Webhook-Fehler',
      color: 'var(--coral)',
      steps: [
        stepSource(BODY),
        (function () {
          var s = stepWebhook(BODY, 'Beim Empfang tritt ein Fehler auf. Weil am Webhook der Fehlerausgang aktiviert ist, bricht n8n nicht still ab, sondern leitet den Lauf gezielt in die Fehlerbehandlung.');
          s.title = 'Fehler am Webhook';
          s.fail = true;
          s.tone = 'error';
          s.meta = [['Bei Fehler', 'continueErrorOutput'], ['Wiederholung', 'aktiv, 3 s Pause']];
          return s;
        })(),
        {
          node: 'hookmail', tone: 'error',
          moves: [{ edge: 'e_hook_err', type: 'err' }],
          title: 'Benachrichtigung über den Fehlerausgang',
          text: 'Über den Fehlerausgang wird sofort eine Mail an die verantwortliche Person verschickt. So fällt ein Problem am Eingang auf, bevor im Live-Ticker Einträge fehlen.',
          meta: [['Betreff', 'n8n Workflow (LiveTicker Webhook)']],
          dataTitle: 'E-Mail',
          data: { to: '<Administrator>', subject: 'n8n Workflow (LiveTicker Webhook)' }
        },
        {
          node: 'hookstop', tone: 'error',
          moves: [{ edge: 'e_hookmail_stop', type: 'err' }],
          title: 'Abbruch mit klarer Meldung',
          text: 'Stop and Error beendet den Lauf mit einer eindeutigen Fehlermeldung. Splitter, KI und Speicherung werden gar nicht erst erreicht.',
          dataTitle: 'Fehlermeldung',
          data: { errorMessage: 'Workflow (LIveTicker) wurde nicht gestartet!' }
        }
      ]
    }
  ];

  window.FLOW = { nodes: nodes, edges: edges, scenarios: scenarios };
})();
