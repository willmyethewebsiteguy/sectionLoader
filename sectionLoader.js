/* =========
  Content Loader
  Load Content anywhere you need it
  This Code is Licensed by Will-Myers.com
========== */
(function () {
  const utils = {
    emitEvent: function (type, detail = {}, elem = document) {
      if (!type) return;
      let event = new CustomEvent(type, {
        bubbles: true,
        cancelable: true,
        detail: detail,
      });
      return elem.dispatchEvent(event);
    },
    async getHTML(url, selector = null) {
      try {
        let response = await fetch(`${url}`);
        let isUserValue = true;
        if (!selector) {
          selector =
            utils.templateVersion == "7"
              ? "main > *:first-child"
              : "#sections, #page-regions";
          isUserValue = false;
        }

        // If the call failed, throw an error
        if (!response.ok) {
          throw `Something went wrong with ${url}`;
        }

        let data = await response.text(),
          frag = document.createRange().createContextualFragment(data),
          source = frag.querySelector(selector);

        if (!source) {
          throw `Could not find ${selector} on ${url}`;
        }

        let section = source.innerHTML;

        if (!isUserValue && source.id == "page-regions") {
          section = Array.from(source.querySelectorAll("section.page-section"))
            .map(el => el.outerHTML)
            .join("");
        }

        if (isUserValue) section = source.outerHTML;

        return section;
      } catch (error) {
        console.error(error);
        return `<div class="load-plugin wm-alert"><p>Hey there, it looks like the url you are using, <code>${url}</code>, doesn't exist. Check the URL in the code block. And don't worry, this note is only showing in the Squarespace Editor, not on the live site.</p><p>If you continue to have issues, reach out to our team here: <a>https://will-myers.com/ask</a></p></div>`;
      }
    },
    getPropertyValue: function (el, prop) {
      let propValue = window.getComputedStyle(el).getPropertyValue(prop),
        cleanedValue = propValue.trim().toLowerCase(),
        value = cleanedValue;

      /*If First & Last Chars are Quotes, Remove*/
      if (
        cleanedValue.charAt(0).includes('"') ||
        cleanedValue.charAt(0).includes("'")
      )
        value = value.substring(1);
      if (
        cleanedValue.charAt(cleanedValue.length - 1).includes('"') ||
        cleanedValue.charAt(cleanedValue.length - 1).includes("'")
      )
        value = value.slice(0, -1);

      if (cleanedValue == "true") value = true;
      if (cleanedValue == "false") value = false;

      return value;
    },
    loaders: document.querySelectorAll('[data-wm-plugin="load"]').length,
    loaded: 0,
    templateVersion: Static.SQUARESPACE_CONTEXT.templateVersion,
    loadScripts: [],
  };

  /*
    Squarespace's site bundle sets up every [data-controller] on the page, even
    ones that are already running. When we run it again for the loaded content,
    each native background video would get a second player and can freeze.
    So we remember the videos the first run picked up, and hide them from ours.
  */
  const siteBundle = {
    selector: 'body > [src*="https://static1.squarespace.com/static/vta"]',
    videos: new Set(),
    rememberVideos() {
      document
        .querySelectorAll('[data-controller="VideoBackgroundNative"]')
        .forEach(el => siteBundle.videos.add(el));
    },
    hideVideos() {
      const hidden = [...siteBundle.videos].filter(el =>
        el.hasAttribute("data-controller")
      );
      hidden.forEach(el => el.removeAttribute("data-controller"));
      // The wm$ Toolkit hides controllers too, while it re-runs the bundle.
      // If another controller is hidden, wait for it to finish (10s at most).
      const other = document.querySelector("[data-controller]");
      const show = (tries = 50) => {
        if (tries > 0 && other && !other.hasAttribute("data-controller")) {
          setTimeout(show, 200, tries - 1);
          return;
        }
        hidden.forEach(el =>
          el.setAttribute("data-controller", "VideoBackgroundNative")
        );
      };
      return () => show();
    },
    /*The first run is always done once DOMContentLoaded has fired*/
    afterFirstRun(callback) {
      const nav = window.performance?.getEntriesByType?.("navigation")[0];
      if (
        document.readyState === "complete" ||
        nav?.domContentLoadedEventStart > 0
      ) {
        callback();
        return;
      }
      let called = false;
      const once = () => {
        if (called) return;
        called = true;
        callback();
      };
      window.addEventListener("DOMContentLoaded", once);
      window.addEventListener("load", once);
    },
  };
  siteBundle.rememberVideos();
  document
    .querySelector(siteBundle.selector)
    ?.addEventListener("load", siteBundle.rememberVideos);

  function loadScripts() {
    if (!utils.loadScripts.length) {
      utils.emitEvent("wmSectionLoader:scriptsLoaded");
      return;
    }

    const hasLoaded = [];
    const scriptPromises = [];

    for (let el of utils.loadScripts) {
      //if (hasLoaded.includes(el.src) || hasLoaded.includes(el.innerHTML) || el.type === 'application/json') continue;
      if (el.type === "application/json") continue;

      const promise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = el.src;
        script.async = el.async;
        let showVideos = () => {};
        script.onload = () => {
          // console.log(`${el.src} loaded successfully`);
          showVideos();
          resolve();
        };
        script.onerror = () => {
          //console.log(`Error occurred while loading ${el.src}`);
          showVideos();
          reject();
        };

        const isInternalScript = !!el.innerHTML.trim();

        if (isInternalScript) {
          eval(el.innerHTML);
          hasLoaded.push(el.innerHTML);
          resolve();
        } else if (el.matches(siteBundle.selector)) {
          // Several loaders can ask for the bundle, but it only runs once
          if (hasLoaded.includes(el.src)) return resolve();
          hasLoaded.push(el.src);
          siteBundle.afterFirstRun(() => {
            // Look the tag up again, the wm$ Toolkit can swap it while we wait
            const tag = document.querySelector(siteBundle.selector);
            showVideos = siteBundle.hideVideos();
            if (tag) tag.replaceWith(script);
            else document.body.appendChild(script);
          });
        } else {
          //document.body.appendChild(script);
          el.parentNode.insertBefore(script, el);
          el.parentNode.removeChild(el);
          hasLoaded.push(el.src);
        }
      });
      scriptPromises.push(promise);
    }

    Promise.allSettled(scriptPromises)
      .then(() => {
        // All scripts have loaded, fire the custom event
        // dataControllerMap.forEach((value, element) => {
        //   element.setAttribute("data-controller", value);
        // });
        utils.emitEvent("wmSectionLoader:scriptsLoaded");
      })
      .catch(error => {
        // dataControllerMap.forEach((value, element) => {
        //   element.setAttribute("data-controller", value);
        // });
        console.error("Error loading scripts:", error);
      })
  }

  window.refactorSectionDividers = () => {
    const loadSections = document.querySelectorAll(
      ".page-section.has-section-divider:has(.wm-load-container)"
    );

    loadSections.forEach(section => {
      if (
        section.querySelector(
          ":scope > .section-divider-display style[data-wm-section-divider-style]"
        )
      )
        return;
      // Find the existing style element in the section
      const dividerStyles = section.querySelector(
        ":scope > .section-divider-display style[data-section-divider-style]"
      );
      if (!dividerStyles) return;

      // Find the next section or the section in the #footer-sections
      let nextSection =
        section.nextElementSibling ||
        document.querySelector("#footer-sections > .page-section");
      if (!nextSection) return;

      // Get the new section ID from the next section
      const newSectionId = nextSection?.getAttribute("data-section-id");
      if (!newSectionId) return;

      // Extract the --divider-height value from the current section's custom properties
      const dividerHeight = getComputedStyle(section)
        .getPropertyValue("--divider-height")
        .trim();
      if (!dividerHeight) return;

      // Create the new CSS rule
      const newRule = `[data-section-id="${newSectionId}"] { --wm-adjusted-previous-section-divider-offset: ${dividerHeight}; }`;

      // Create a new style element
      const newStyleElement = document.createElement("style");
      newStyleElement.setAttribute("data-wm-section-divider-style", "");
      newStyleElement.textContent = newRule;

      dividerStyles.parentNode.insertBefore(
        newStyleElement,
        dividerStyles.nextSibling
      );
    });
  };

  let LoadContent = (function () {
    function loadSquarespaceContent(instance) {
      let container = instance.elements.container;
      window.Squarespace?.initializeLayoutBlocks(Y, Y.one(container));
      window.Squarespace?.initializeNativeVideo(Y, Y.one(container));
      window.Squarespace?.initializePageContent(Y, Y.one(container));
      initializeCommerce(container);
    }
    function initWMPlugins() {
      if (typeof window.wmListSectionSync?.init === "function") {
        window.wmListSectionSync.init();
      }
      if (typeof window.wmSectionSlider?.init === "function") {
        window.wmSectionSlider.init();
      }
    }
    function initializeCommerce(container) {
      // Re-initializing Commerce can be risky.
      // Remove all "add to cart buttons" first and replace them
      // so you don't double add products
      const shouldInitialize = !!container.querySelectorAll(
        ".sqs-add-to-cart-button"
      ).length;
      const allAddToCartButtons = document.querySelectorAll(
        ".sqs-add-to-cart-button"
      );

      if (shouldInitialize) {
        
        const afterpayComponents = document.querySelectorAll(
          '[data-afterpay="true"]'
        );
        const context = window.Static?.SQUARESPACE_CONTEXT;
        const nativeProductReviewsEnabled =
          context?.websiteSettings?.storeSettings?.merchandisingSettings
            ?.displayNativeProductReviewsEnabled;
       const importedProductReviewsEnabled =
          context?.websiteSettings?.storeSettings?.merchandisingSettings
            ?.displayImportedProductReviewsEnabled;
        // Temporarily disable Afterpay and native product reviews
        afterpayComponents.forEach(el => el.removeAttribute("data-afterpay"));
        if (context?.websiteSettings?.storeSettings?.merchandisingSettings) {
          context.websiteSettings.storeSettings.merchandisingSettings.displayNativeProductReviewsEnabled = false;
          context.websiteSettings.storeSettings.merchandisingSettings.displayImportedProductReviewsEnabled = false;
        }
        // For each button, replace it with a clone to remove event listeners
        allAddToCartButtons.forEach(button => {
          const clone = button.cloneNode(true);
          button.parentNode.replaceChild(clone, button);
        });
        // Reinitialize Squarespace Commerce
        if (typeof Y.Squarespace?.Commerce?.initializeCommerce === "function") {
          Y.Squarespace.Commerce.initializeCommerce();
        }

        afterpayComponents.forEach(el => el.setAttribute('data-afterpay', 'true'));
        if (context?.websiteSettings?.storeSettings?.merchandisingSettings) {
          context.websiteSettings.storeSettings.merchandisingSettings.displayNativeProductReviewsEnabled = nativeProductReviewsEnabled;
          context.websiteSettings.storeSettings.merchandisingSettings.displayImportedProductReviewsEnabled = importedProductReviewsEnabled;
        }
      }
    }

    function pushScripts(instance) {
      let allow = utils.getPropertyValue(
          instance.elements.container,
          "--load-scripts"
        ),
        scripts = instance.elements.scripts;

      if (allow === "false" || allow === false) return;
      if (!scripts.length) return;
      scripts.forEach(el => utils.loadScripts.push(el));
    }
    function pushSqsSpecificScripts(instance) {
      /*Like Background Videos*/
      let hasBkgVideos = instance.elements.bkgVideos.length;
      let hasProductItems = instance.elements.productItems.length;
      let hasListSection = instance.elements.listSection.length;
      let hasGallerySection = instance.elements.gallerySection.length;
      let hasBkgFx = instance.elements.bkgFx.length;
      let hasColorThemeStyles =
        document.head.querySelector("#colorThemeStyles");
      let hasShapeBlocks = instance.elements.shapeBlocks.length;

      /*If Background Video or Gallery Section*/
      if (
        hasBkgVideos ||
        hasListSection ||
        hasGallerySection ||
        hasBkgFx ||
        hasProductItems
      ) {
        let sqsLoaderScript = document.querySelector(siteBundle.selector);
        utils.loadScripts.push(sqsLoaderScript);
      }

      if (hasShapeBlocks) {
        loadShapeBlocks(instance);
      }
      window.refactorSectionDividers();
      if (hasColorThemeStyles) {
        //addModifiedStyleElement(hasColorThemeStyles)
      }
    }
    function imageLoader(instance) {
      //if (!document.body.classList.contains('sqs-edit-mode')) return;
      let bkgImages = instance.elements.bkgImages;
      let summaryImages = instance.elements.summaryImages;
      const images = [...bkgImages, ...summaryImages];
      images.forEach(el => {
        el.classList.add("wm-image-loaded");
        let fData = el.dataset.imageFocalPoint.split(",");
        let focalPoint = {};
        focalPoint.x = parseFloat(fData[0]) * 100 + "%";
        focalPoint.y = parseFloat(fData[1]) * 100 + "%";
        el.style.setProperty("--x", focalPoint.x);
        el.style.setProperty("--y", focalPoint.y);
        el.dataset.load = true;
        el.src = el.dataset.src;
      });
    }
    function loadShapeBlocks(instance) {
      if (document.querySelector("style#wm-shape-block-styles")) {
        unhideShapeBlocks();
        return;
      }
      addStyles();
      unhideShapeBlocks();

      function addStyles() {
        const styleContent = `
          .sqs-block[data-definition-name="website.components.shape"] svg.sqs-shape {
            fill: var(--shape-block-background-color);
            stroke: var(--shape-block-stroke-color);
          }
          .sqs-block[data-definition-name="website.components.shape"] .sqs-shape-rectangle {
            background: var(--shape-block-background-color);
            border-color: var(--shape-block-stroke-color);
          }
          .sqs-block[data-definition-name="website.components.shape"] .sqs-block-content,
          .sqs-block[data-definition-name="website.components.shape"] .sqs-block-alignment-wrapper {
            height: 100%;
          }
          .sqs-block[data-definition-name="website.components.shape"] .sqs-block-alignment-wrapper {
            display: flex;
          }
          .sqs-block[data-definition-name="website.components.shape"] .sqs-shape {
            display: block;
            position: absolute;
            overflow: visible;
          }
          .sqs-block[data-definition-name="website.components.shape"] .sqs-shape-block-container {
            position: relative;
            color: var(--shape-block-dropshadow-color);
          }`;

        const styleElement = document.createElement("style");
        styleElement.id = "wm-shape-block-styles";
        styleElement.type = "text/css";
        styleElement.appendChild(document.createTextNode(styleContent));
        document.head.appendChild(styleElement);


      }
      function unhideShapeBlocks() {
        const selector = '.sqs-block[data-definition-name="website.components.shape"] .sqs-shape-block-container.hidden-stretch-block';
        const hiddenShapeBlocks = document.querySelectorAll(selector);
        hiddenShapeBlocks.forEach(el => el.classList.remove('hidden-stretch-block'));
      }
    }

    async function buildHTML(instance) {
      let container = instance.elements.container,
        target = instance.settings.target,
        url = instance.settings.url,
        selector = instance.settings.selector;

      let html = await utils.getHTML(url, selector);
      container.insertAdjacentHTML("afterbegin", html);
      loadSquarespaceContent(instance);
      initWMPlugins();
      pushScripts(instance);
      pushSqsSpecificScripts(instance);
      imageLoader(instance);
      utils.loaded += 1;

      if (utils.loaded == utils.loaders) {
        loadScripts();
      } else {
        utils.emitEvent("wmSectionLoader:scriptsLoaded");
      }
      utils.emitEvent("wmSectionLoader:loaded", {
        block: container,
        target: target ? target : null,
      });

      return container;
    }

    function Constructor(el) {
      let instance = this;
      instance.settings = {
        get target() {
          return el.dataset.target;
        },
        get url() {
          let target = this.target;
          let url = this.target;
          if (url.includes(" ")) url = target.split(" ")[0];
          return url;
        },
        get selector() {
          let target = this.target;
          let selector = null;
          if (target.includes(" ")) {
            selector = target.split(" ").slice(1).join(" ");
          } else if (target.includes("#")) {
            selector = "#" + target.split("#")[1];
          }
          return selector;
        },
      };
      instance.elements = {
        container: el,
        get scripts() {
          return this.container.querySelectorAll("script");
        },
        get bkgVideos() {
          return this.container.querySelectorAll(
            ".section-background .sqs-video-background-native"
          );
        },
        get bkgImages() {
          return this.container.querySelectorAll(
            ".section-background > img:not(.wm-image-loaded)"
          );
        },
        get bkgFx() {
          return this.container.querySelectorAll(".background-fx-canvas");
        },
        get productItems() {
          return this.container.querySelectorAll(
            "article.ProductItem .ProductItem-summary"
          );
        },
        get summaryImages() {
          return this.container.querySelectorAll(
            ".summary-item .summary-thumbnail img"
          );
        },
        get shapeBlocks() {
          return this.container.querySelectorAll(
            '.sqs-block[data-definition-name="website.components.shape"]'
          );
        },
        get listSection() {
          return this.container.querySelectorAll(
            ".page-section.user-items-list-section"
          );
        },
        get gallerySection() {
          return this.container.querySelectorAll(
            ".page-section.gallery-section"
          );
        },
      };

      instance.elements.container.classList.add("wm-load-container");
      buildHTML(instance);
    }

    return Constructor;
  })();

  let initContentLoads = () => {
    let contentLoads = document.querySelectorAll('[data-wm-plugin="load"]');
    if (!contentLoads.length) return;
    for (let el of contentLoads) {
      if (el.classList.contains("wm-load-container")) continue;
      new LoadContent(el);
    }
  };
  initContentLoads();
  window.addEventListener("mercury:load", initContentLoads);
  window.wmInitContentLoad = initContentLoads;
})();
