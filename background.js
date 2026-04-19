// background.js

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'fetchRawHTML') {
    fetch(request.url, {
      method: "GET",
      // Sometimes adding headers is counter-productive because it triggers CORS preflight (OPTIONS),
      // which most bots will block. Simple extension fetch is often enough to bypass regular CORS.
    })
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP error! Status: ${response.status}`);
        }
        return response.text();
      })
      .then(htmlText => {
        sendResponse({ success: true, data: htmlText });
      })
      .catch(error => {
        console.error("Fetch error in background script:", error);
        sendResponse({ success: false, error: error.message });
      });
      
    // Return true to indicate that we will send the response asynchronously
    return true; 
  }
});
