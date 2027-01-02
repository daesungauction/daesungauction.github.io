(async () => {
  try {
    const codes = ['1111000000', '1114000000', '1117000000', '1120000000', '1121500000', '1123000000', '1126000000', '1129000000', '1130500000', '1132000000', '1135000000', '1138000000', '1141000000', '1144000000', '1147000000', '1150000000', '1153000000', '1154500000', '1156000000', '1159000000', '1162000000', '1165000000', '1168000000', '1171000000', '1174000000'];
    const out = { tried: [], found: null };
    for (const code of codes) {
      const body = {
        filter: {
          tradeTypes: ['A1'],
          realEstateTypes: ['A05', 'A06', 'A07', 'C02', 'F01', 'C03', 'C04', 'D05'],
          dealPrice: { max: 110000000 },
          approvalElapsedYear: { min: 15 },
          legalDivisionNumbers: [code],
          legalDivisionType: 'GUN'
        },
        articlePagingRequest: { size: 30, userChannelType: 'PC', articleSortType: 'DATE_DESC', lastInfo: [] }
      };
      const r = await fetch('/front-api/v1/article/legalDivisionArticleList', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(body)
      });
      const j = await r.json();
      const lst = (j && j.result && j.result.list) || [];
      out.tried.push(code + ':' + lst.length);
      if (lst.length && !out.found) { out.found = { code, item: lst[0], second: lst[1] || null }; break; }
      await new Promise(res => setTimeout(res, 250));
    }
    window.__coordProbe = out;
  } catch (e) {
    window.__coordProbe = { error: String(e && e.stack || e) };
  }
})();
