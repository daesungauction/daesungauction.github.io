(async () => {
  try {
    const body = {
      filter: {
        tradeTypes: ['A1'],
        realEstateTypes: ['A05', 'A06', 'A07', 'C02', 'F01', 'C03', 'C04', 'D05'],
        dealPrice: { max: 110000000 },
        approvalElapsedYear: { min: 15 },
        legalDivisionNumbers: ['1111000000'],
        legalDivisionType: 'GUN'
      },
      articlePagingRequest: { size: 5, userChannelType: 'PC', articleSortType: 'DATE_DESC', lastInfo: [] }
    };
    const r = await fetch('/front-api/v1/article/legalDivisionArticleList', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    window.__coordProbe = { status: r.status, json: j };
  } catch (e) {
    window.__coordProbe = { error: String(e && e.stack || e) };
  }
})();
