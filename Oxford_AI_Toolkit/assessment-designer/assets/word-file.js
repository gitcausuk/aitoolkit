/* Makes a Word file (.docx) in the browser, with no library and nothing sent anywhere.
   A .docx is a zip of XML files. This turns the report's HTML into those files and zips them. */
(function () {
  'use strict';

  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const BLUE = '002147', TEXT = '211D1C', RULE = 'D9D8D6', SHELL = 'F1EEE9', VIRIDIAN = '15616D';
  const COLUMNS = [3200, 6438]; // twentieths of a point; together the width between A4 margins

  function xml(text) {
    return String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---- Text -------------------------------------------------------------------
  function run(text, format) {
    const look = (format.link ? '<w:rStyle w:val="Hyperlink"/>' : '') + (format.bold ? '<w:b/><w:bCs/>' : '') + (format.italic ? '<w:i/><w:iCs/>' : '');
    const inner = String(text).replace(/\r\n?/g, '\n').split('\n').map(line =>
      line.split('\t').map(part => part ? '<w:t xml:space="preserve">' + xml(part) + '</w:t>' : '').join('<w:tab/>')
    ).join('<w:br/>');
    return inner ? '<w:r>' + (look ? '<w:rPr>' + look + '</w:rPr>' : '') + inner + '</w:r>' : '';
  }

  function runs(node, format, links) {
    return Array.from(node.childNodes).map(child => {
      if (child.nodeType === 3) return run(child.nodeValue, format);
      if (child.nodeType !== 1) return '';
      const tag = child.tagName;
      if (tag === 'BR') return '<w:r><w:br/></w:r>';
      if (tag === 'STRONG' || tag === 'B') return runs(child, Object.assign({}, format, { bold: true }), links);
      if (tag === 'EM' || tag === 'I') return runs(child, Object.assign({}, format, { italic: true }), links);
      if (tag === 'A' && /^(https?|mailto):/i.test(child.getAttribute('href') || '')) {
        links.push(child.getAttribute('href'));
        return '<w:hyperlink r:id="link' + links.length + '" w:history="1">' + runs(child, Object.assign({}, format, { link: true }), links) + '</w:hyperlink>';
      }
      return runs(child, format, links);
    }).join('');
  }

  function paragraph(style, content) {
    return '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + content + '</w:p>';
  }

  // ---- Blocks -----------------------------------------------------------------
  const STYLE_OF = { H1: 'Heading1', H2: 'Heading2', H3: 'Heading3' };
  const CLASS_STYLE = { notice: 'Notice', 'brief-line': 'Brief', 'brief-title': 'BriefHeading', 'brief-heading': 'BriefHeading' };

  function table(node, links) {
    const rows = Array.from(node.querySelectorAll('tr')).map(row => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
      Array.from(row.children).map((cell, i) => '<w:tc><w:tcPr><w:tcW w:w="' + COLUMNS[i] + '" w:type="dxa"/></w:tcPr>' +
        paragraph('TableText', runs(cell, { bold: i === 0 }, links)) + '</w:tc>').join('') + '</w:tr>').join('');
    return '<w:tbl><w:tblPr><w:tblStyle w:val="ReportTable"/><w:tblW w:w="' + (COLUMNS[0] + COLUMNS[1]) + '" w:type="dxa"/><w:tblLayout w:type="fixed"/>' +
      '<w:tblLook w:val="0680" w:firstRow="0" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>' +
      '<w:tblGrid>' + COLUMNS.map(width => '<w:gridCol w:w="' + width + '"/>').join('') + '</w:tblGrid>' + rows + '</w:tbl>';
  }

  function block(node, links) {
    if (node.nodeType !== 1) return node.nodeType === 3 && node.nodeValue.trim() ? paragraph('', run(node.nodeValue, {})) : '';
    const tag = node.tagName;
    if (STYLE_OF[tag]) return paragraph(STYLE_OF[tag], runs(node, {}, links));
    if (tag === 'P') return paragraph(CLASS_STYLE[node.className] || '', runs(node, {}, links));
    if (tag === 'UL') {
      const style = node.className === 'checklist' ? 'Checklist' : 'ListBullet';
      return Array.from(node.children).map(item => paragraph(style, runs(item, {}, links))).join('');
    }
    if (tag === 'TABLE') return table(node, links);
    return Array.from(node.childNodes).map(child => block(child, links)).join('');
  }

  // ---- Styles -----------------------------------------------------------------
  function font(name) { return '<w:rFonts w:ascii="' + name + '" w:hAnsi="' + name + '" w:cs="' + name + '"/>'; }
  function style(id, name, basedOn, paragraphLook, textLook, extra) {
    return '<w:style w:type="paragraph"' + (/^(Heading|ListBullet)/.test(id) ? '' : ' w:customStyle="1"') + ' w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="' + basedOn + '"/>' + (extra || '') +
      '<w:qFormat/>' + (paragraphLook ? '<w:pPr>' + paragraphLook + '</w:pPr>' : '') + (textLook ? '<w:rPr>' + textLook + '</w:rPr>' : '') + '</w:style>';
  }
  function heading(level, size, before, after, border) {
    return style('Heading' + level, 'heading ' + level, 'Normal',
      '<w:keepNext/><w:keepLines/>' + (border ? '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="' + BLUE + '"/></w:pBdr>' : '') +
      '<w:spacing w:before="' + before + '" w:after="' + after + '" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="' + (level - 1) + '"/>',
      font('Noto Serif') + '<w:b/><w:bCs/><w:color w:val="' + BLUE + '"/><w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>', '<w:next w:val="Normal"/>');
  }
  function box(sides) {
    return '<w:pBdr>' + sides.map(side => '<w:' + side + ' w:val="single" w:sz="6" w:space="' + (side === 'left' || side === 'right' ? 8 : 6) + '" w:color="' + RULE + '"/>').join('') + '</w:pBdr>';
  }
  const BRIEF_BOX = box(['top', 'left', 'bottom', 'right']);

  const STYLES = HEAD + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr>' + font('Roboto') +
    '<w:color w:val="' + TEXT + '"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB" w:eastAsia="en-GB" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    heading(1, 44, 0, 240, true) + heading(2, 30, 400, 120) + heading(3, 24, 280, 80) +
    style('ListBullet', 'List Bullet', 'Normal', '<w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:after="60"/>') +
    style('Checklist', 'Checklist', 'Normal', '<w:spacing w:after="80"/><w:ind w:left="397" w:hanging="397"/>') +
    style('Notice', 'Notice', 'Normal', '<w:pBdr><w:left w:val="single" w:sz="36" w:space="10" w:color="' + VIRIDIAN + '"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="' + SHELL + '"/><w:spacing w:before="280" w:after="200"/><w:ind w:left="280"/>') +
    style('Brief', 'Working draft', 'Normal', BRIEF_BOX + '<w:spacing w:after="60"/><w:ind w:left="180" w:right="180"/>') +
    style('BriefHeading', 'Working draft heading', 'Brief', '<w:keepNext/><w:spacing w:before="180" w:after="40"/><w:outlineLvl w:val="2"/>', '<w:b/><w:bCs/><w:color w:val="' + BLUE + '"/>') +
    style('TableText', 'Table text', 'Normal', '<w:spacing w:before="60" w:after="60"/>') +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="' + BLUE + '"/><w:u w:val="single"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:customStyle="1" w:styleId="ReportTable"><w:name w:val="Report table"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => '<w:' + side + ' w:val="single" w:sz="6" w:space="0" w:color="' + RULE + '"/>').join('') +
    '</w:tblBorders></w:tblPr><w:tblStylePr w:type="firstCol"><w:rPr><w:color w:val="' + BLUE + '"/></w:rPr></w:tblStylePr></w:style></w:styles>';

  const NUMBERING = HEAD + '<w:numbering ' + W + '><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="\u2022"/><w:lvlJc w:val="left"/>' +
    '<w:pPr><w:ind w:left="397" w:hanging="284"/></w:pPr><w:rPr>' + font('Arial') + '</w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';

  // Roboto and Noto Serif are the University's typefaces; the second name is used where they aren't installed.
  const FONTS = HEAD + '<w:fonts ' + W + '><w:font w:name="Roboto"><w:altName w:val="Arial"/><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font>' +
    '<w:font w:name="Noto Serif"><w:altName w:val="Georgia"/><w:charset w:val="00"/><w:family w:val="roman"/><w:pitch w:val="variable"/></w:font></w:fonts>';

  const SETTINGS = HEAD + '<w:settings ' + W + '><w:zoom w:percent="100"/><w:defaultTabStop w:val="397"/><w:characterSpacingControl w:val="doNotCompress"/>' +
    '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-GB"/></w:settings>';

  // ---- Zip (stored, not compressed) ---------------------------------------------
  const CRC = new Uint32Array(256).map((unused, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function record(fields) {
    const size = fields.reduce((sum, field) => sum + field[0], 0), out = new Uint8Array(size), view = new DataView(out.buffer);
    let at = 0;
    fields.forEach(field => { if (field[0] === 4) view.setUint32(at, field[1], true); else view.setUint16(at, field[1], true); at += field[0]; });
    return out;
  }
  function zip(files, when) {
    const encoder = new TextEncoder(), parts = [], directory = [];
    const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1;
    const date = Math.max(0, when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
    let offset = 0;
    files.forEach(file => {
      const name = encoder.encode(file[0]), data = encoder.encode(file[1]), crc = crc32(data);
      const shared = [[2, 20], [2, 0], [2, 0], [2, time], [2, date], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
      const local = record([[4, 0x04034B50]].concat(shared));
      directory.push(record([[4, 0x02014B50], [2, 20]].concat(shared, [[2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])), name);
      parts.push(local, name, data);
      offset += local.length + name.length + data.length;
    });
    const size = directory.reduce((sum, part) => sum + part.length, 0);
    return parts.concat(directory, record([[4, 0x06054B50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]));
  }

  // ---- The file -----------------------------------------------------------------
  function fromHTML(html, details) {
    const title = (details && details.title) || 'Report', now = new Date(), stamp = now.toISOString().slice(0, 19) + 'Z', links = [];
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    const content = Array.from(body.childNodes).map(node => block(node, links)).join('');
    const documentXML = HEAD + '<w:document ' + W + ' ' + R + '><w:body>' + content +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const relationship = (id, type, target, external) => '<Relationship Id="' + id + '" Type="' + REL + type + '" Target="' + xml(target) + '"' + (external ? ' TargetMode="External"' : '') + '/>';
    const relationships = list => HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.join('') + '</Relationships>';
    const files = [
      ['[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        [['document', 'document.main'], ['styles', 'styles'], ['numbering', 'numbering'], ['fontTable', 'fontTable'], ['settings', 'settings']].map(part => '<Override PartName="/word/' + part[0] + '.xml" ContentType="' + TYPE + part[1] + '+xml"/>').join('') +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
      ['_rels/.rels', relationships([relationship('doc', 'officeDocument', 'word/document.xml'),
        '<Relationship Id="core" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'])],
      ['docProps/core.xml', HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + xml(title) + '</dc:title><dc:creator>Oxford AI toolkit: Assessment designer</dc:creator><dc:language>en-GB</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">' + stamp + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + stamp + '</dcterms:modified></cp:coreProperties>'],
      ['word/document.xml', documentXML], ['word/styles.xml', STYLES], ['word/numbering.xml', NUMBERING], ['word/fontTable.xml', FONTS], ['word/settings.xml', SETTINGS],
      ['word/_rels/document.xml.rels', relationships([relationship('styles', 'styles', 'styles.xml'), relationship('numbering', 'numbering', 'numbering.xml'), relationship('fonts', 'fontTable', 'fontTable.xml'), relationship('settings', 'settings', 'settings.xml')]
        .concat(links.map((href, i) => relationship('link' + (i + 1), 'hyperlink', href, true))))]
    ];
    return new Blob(zip(files, now), { type: TYPE + 'document' });
  }

  window.WordFile = Object.freeze({ fromHTML: fromHTML });
})();
