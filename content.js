(async function init() {
  const titleElement = document.querySelector('#productTitle');
  let amazonPriceElement = document.querySelector('.a-price .a-offscreen') || 
                           document.querySelector('#priceblock_ourprice') || 
                           document.querySelector('#priceblock_dealprice');
  
  if (!titleElement || !amazonPriceElement) return;

  const productTitleFull = titleElement.innerText.trim();
  const amazonPriceText = amazonPriceElement.innerText.trim();
  const amazonPriceVal = parseFloat(amazonPriceText.replace(/[^0-9.]/g, ''));
  
  const searchTitle = productTitleFull.split(' ').slice(0, 5).join(' ');

  injectOverlay(searchTitle, amazonPriceText);

  let flipkartData = null;
  let shopsyData = null;

  await Promise.all([
    fetchFlipkartPrice(searchTitle).then(data => flipkartData = data).catch(updateFlipkartError),
    fetchShopsyPrice(searchTitle).then(data => shopsyData = data).catch(updateShopsyError)
  ]);

  updateOverlay(amazonPriceVal, amazonPriceText, flipkartData, shopsyData);
})();

function injectOverlay(title, amazonPriceText) {
  const overlay = document.createElement('div');
  overlay.id = 'price-compare-overlay';
  
  overlay.innerHTML = `
    <div class="pc-header">
      <span>AI Price Compare</span>
      <span class="pc-close" onclick="document.getElementById('price-compare-overlay').remove()">✕</span>
    </div>
    <div class="pc-content">
      <div class="pc-stat-row">
        <span class="pc-platform">Amazon (Current)</span>
        <span class="pc-price pc-amazon-price">${amazonPriceText}</span>
      </div>
      <div class="pc-stat-row" id="pc-flipkart-row">
        <span class="pc-platform">Flipkart</span>
        <div class="pc-loading">Fetching async data...</div>
      </div>
      <div class="pc-stat-row" id="pc-shopsy-row">
        <span class="pc-platform">Shopsy</span>
        <div class="pc-loading">Fetching async data...</div>
      </div>
      <div id="pc-decision-container"></div>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function fetchFlipkartPrice(searchQuery) {
  const url = `https://www.flipkart.com/search?q=${encodeURIComponent(searchQuery)}`;
  
  const text = await new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action: 'fetchRawHTML', url: url }, (response) => {
      if (chrome.runtime.lastError) {
        return reject(new Error(chrome.runtime.lastError.message));
      }
      if (response && response.success) {
        resolve(response.data);
      } else {
        reject(new Error(response ? response.error : 'Unknown error'));
      }
    });
  });
  
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');
  
  let priceEl = doc.querySelector('div.Nx9bqj') || doc.querySelector('div._30jeq3');
  if (!priceEl) throw new Error('Price not found');

  const flipkartPriceText = priceEl.innerText.trim();
  const flipkartPriceVal = parseFloat(flipkartPriceText.replace(/[^0-9.]/g, ''));

  let linkEl = doc.querySelector('a.CGtC98') || doc.querySelector('a._1fQZEK') || doc.querySelector('a.VJA3rP');
  let flipkartLink = linkEl ? `https://www.flipkart.com${linkEl.getAttribute('href')}` : url;

  return { platform: 'Flipkart', priceText: flipkartPriceText, priceVal: flipkartPriceVal, link: flipkartLink };
}

async function fetchShopsyPrice(searchQuery) {
  const url = `https://www.shopsy.in/search?q=${encodeURIComponent(searchQuery)}`;
  
  const text = await new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action: 'fetchRawHTML', url: url }, (response) => {
      if (chrome.runtime.lastError) {
        return reject(new Error(chrome.runtime.lastError.message));
      }
      if (response && response.success) {
        resolve(response.data);
      } else {
        reject(new Error(response ? response.error : 'Unknown error'));
      }
    });
  });
  
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');
  
  // Since Shopsy uses similar architecture to Flipkart:
  let priceEl = doc.querySelector('div.Nx9bqj') || doc.querySelector('div._30jeq3');
  if (!priceEl) throw new Error('Price not found');

  const shopsyPriceText = priceEl.innerText.trim();
  const shopsyPriceVal = parseFloat(shopsyPriceText.replace(/[^0-9.]/g, ''));

  let linkEl = doc.querySelector('a.CGtC98') || doc.querySelector('a._1fQZEK') || doc.querySelector('a.VJA3rP');
  let shopsyLink = linkEl ? `https://www.shopsy.in${linkEl.getAttribute('href')}` : url;

  return { platform: 'Shopsy', priceText: shopsyPriceText, priceVal: shopsyPriceVal, link: shopsyLink };
}

function updateFlipkartError() {
  document.getElementById('pc-flipkart-row').innerHTML = `
    <span class="pc-platform">Flipkart</span>
    <span class="pc-price error-text">Data unavailable</span>
  `;
}

function updateShopsyError() {
  document.getElementById('pc-shopsy-row').innerHTML = `
    <span class="pc-platform">Shopsy</span>
    <span class="pc-price error-text">Data unavailable</span>
  `;
}

function updateOverlay(amazonPriceVal, amazonPriceText, flipkartData, shopsyData) {
  if (flipkartData) {
    document.getElementById('pc-flipkart-row').innerHTML = `
      <span class="pc-platform">Flipkart</span>
      <span class="pc-price pc-flipkart-price">${flipkartData.priceText}</span>
    `;
  }
  
  if (shopsyData) {
    document.getElementById('pc-shopsy-row').innerHTML = `
      <span class="pc-platform">Shopsy</span>
      <span class="pc-price pc-shopsy-price">${shopsyData.priceText}</span>
    `;
  }

  // Find best deal
  let bestData = { platform: 'Amazon', priceVal: amazonPriceVal, link: '#' };
  
  if (flipkartData && flipkartData.priceVal < bestData.priceVal) {
    bestData = flipkartData;
  }
  if (shopsyData && shopsyData.priceVal < bestData.priceVal) {
    bestData = shopsyData;
  }

  const decisionContainer = document.getElementById('pc-decision-container');
  let decisionHtml = '';

  if (bestData.platform !== 'Amazon') {
    const diff = amazonPriceVal - bestData.priceVal;
    decisionHtml = `
      <div class="pc-decision">
        <strong>Recommendation:</strong><br/>
        Switch to ${bestData.platform} to save <strong>₹${diff.toFixed(2)}</strong>
      </div>
      <a href="${bestData.link}" target="_blank" class="pc-link-btn">Buy on ${bestData.platform} Instead</a>
    `;
  } else {
    decisionHtml = `
      <div class="pc-decision">
        <strong>Recommendation:</strong><br/>
        Amazon is the cheapest right now!
      </div>
    `;
  }

  decisionContainer.innerHTML = decisionHtml;
}
