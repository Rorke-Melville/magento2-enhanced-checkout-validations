/**
 * Gelmar Checkout - Place Order Mixin
 * 
 * Author: Rorke Melville
 * Refactored for performance and scope isolation
 * Updated to use external CSS styling
 */
define([
    'mage/utils/wrapper',
    'jquery',
    'Magento_Checkout/js/model/quote',
    'Magento_Ui/js/model/messageList',
    'gelmarClearOutValidation'
], function (wrapper, $, quote, messageList, clearOutValidation) {
    'use strict';

    // Early exit if not on checkout page
    if (!window.location.pathname.includes('/checkout/')) {
        return function(placeOrderAction) {
            return placeOrderAction;
        };
    }

    /**
     * Configuration constants
     */
    var CONFIG = {
        popupId: 'gelmar-clear-out-popup',
        animationDuration: 400,
        focusDelay: 600,
        scrollSpeed: 500,
        maxPopupHeight: '90vh',
        maxPopupWidth: '520px',
        eventNamespace: '.gelmarClearOut',
        clickCollectMethodCode: 'flatrate_flatrate'
    };

    /**
     * Module instance tracker to prevent multiple initializations
     */
    var ModuleState = {
        initialized: false,
        activeInstances: 0,
        isValidating: false,
        validationCache: null,
        cacheExpiry: null,
        
        canInitialize: function() {
            return !this.initialized;
        },
        
        markInitialized: function() {
            this.initialized = true;
            this.activeInstances++;
        },
        
        cleanup: function() {
            this.activeInstances = Math.max(0, this.activeInstances - 1);
            if (this.activeInstances === 0) {
                this.initialized = false;
            }
        },

        getCachedValidation: function() {
            if (this.validationCache && this.cacheExpiry && Date.now() < this.cacheExpiry) {
                return this.validationCache;
            }
            return null;
        },
        
        setCachedValidation: function(result) {
            this.validationCache = result;
            this.cacheExpiry = Date.now() + 2000;
        },

        clearValidationCache: function() {
            this.validationCache = null;
            this.cacheExpiry = null;
        }
    };

    /**
     * Security utilities - prevent XSS attacks
     */
    var SecurityUtils = {
        escapeHtml: function(text) {
            if (typeof text !== 'string') {
                return '';
            }
            var map = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#039;'
            };
            return text.replace(/[&<>"']/g, function(m) { return map[m]; });
        },

        sanitizeNumber: function(num) {
            var parsed = parseFloat(num);
            return isNaN(parsed) ? 0 : parsed;
        }
    };

    /**
     * Enhanced Resource management - prevent memory leaks
     */
    var ResourceManager = {
        timeouts: new Map(),
        intervals: new Map(),
        domElements: new Set(),
        observers: new Set(),
        eventNamespace: CONFIG.eventNamespace,
        
        addTimeout: function(id, name) {
            this.timeouts.set(name || 'anonymous_' + Date.now(), id);
            return id;
        },

        addInterval: function(id, name) {
            this.intervals.set(name || 'anonymous_' + Date.now(), id);
            return id;
        },
        
        addDOMElement: function(element) {
            if (element && element.nodeType) {
                this.domElements.add(element);
            }
        },
        
        addObserver: function(observer) {
            if (observer && typeof observer.disconnect === 'function') {
                this.observers.add(observer);
            }
        },

        clearTimeout: function(name) {
            if (this.timeouts.has(name)) {
                clearTimeout(this.timeouts.get(name));
                this.timeouts.delete(name);
            }
        },

        cleanup: function() {
            try {
                this.timeouts.forEach(function(id) {
                    clearTimeout(id);
                });
                this.timeouts.clear();

                this.intervals.forEach(function(id) {
                    clearInterval(id);
                });
                this.intervals.clear();

                this.observers.forEach(function(observer) {
                    try {
                        observer.disconnect();
                    } catch (e) {
                        console.warn('Error disconnecting observer:', e);
                    }
                });
                this.observers.clear();

                this.domElements.forEach(function(element) {
                    try {
                        if (element.parentNode) {
                            element.parentNode.removeChild(element);
                        }
                    } catch (e) {
                        console.warn('Error removing DOM element:', e);
                    }
                });
                this.domElements.clear();

                var $context = $('.checkout-container, body');
                $context.off(this.eventNamespace);

                $('#' + CONFIG.popupId).remove();
                
                var $storeSelect = $('#osc_order_comment');
                $storeSelect.off('change' + this.eventNamespace);
                
            } catch (error) {
                console.error('Error during resource cleanup:', error);
            }
        }
    };

    /**
     * Popup configuration factory
     */
    var PopupConfigFactory = {
        create: function(validation) {
            var baseConfig = {
                id: CONFIG.popupId,
                maxHeight: CONFIG.maxPopupHeight,
                maxWidth: CONFIG.maxPopupWidth
            };

            switch (validation.reason) {
                case 'delivery_not_allowed':
                    return this._createDeliveryConfig(baseConfig, validation);
                case 'insufficient_stock':
                    return this._createStockConfig(baseConfig, validation);
                case 'clearout_insufficient_stock':
                    return this._createClearOutStockConfig(baseConfig, validation);
                case 'regular_stock_warning':
                    return this._createWarningConfig(baseConfig, validation);
                default:
                    return this._createErrorConfig(baseConfig, validation);
            }
        },

        _createDeliveryConfig: function(base, validation) {
            return Object.assign(base, {
                theme: 'teal',
                title: 'Clear Out Notice',
                subtitle: 'Collection required for these items',
                icon: 'truck',
                message: '<strong>Please Note:</strong> Clear out products are available for in-store collection only. Please select <strong>Click & Collect</strong> to continue with your order.',
                showProceed: false,
                buttonText: 'Understood'
            });
        },

        _createStockConfig: function(base, validation) {
            var storeName = validation.storeDetails && validation.storeDetails.storeName 
                ? validation.storeDetails.storeName.replace('Gelmar ', '') 
                : 'your selected store';
            return Object.assign(base, {
                theme: 'teal',
                title: 'Stock Unavailable',
                subtitle: 'Insufficient inventory for these items',
                icon: 'warning',
                message: '<strong>Stock Alert:</strong> Some clear-out items exceed available stock at <strong>' + SecurityUtils.escapeHtml(storeName) + '</strong>. Please adjust quantities or select a different store.',
                showProceed: false,
                buttonText: 'Understood'
            });
        },

        _createClearOutStockConfig: function(base, validation) {
            var storeName = validation.storeDetails && validation.storeDetails.storeName 
                ? validation.storeDetails.storeName.replace('Gelmar ', '') 
                : 'your selected store';
            return Object.assign(base, {
                theme: 'teal',
                title: 'Stock Unavailable',
                subtitle: 'Insufficient inventory for clear-out products',
                icon: 'warning',
                message: '<strong>Stock Alert:</strong> Some clear-out items exceed available stock at <strong>' + SecurityUtils.escapeHtml(storeName) + '</strong>. Please adjust quantities or select a different store.',
                showProceed: false,
                buttonText: 'Understood',
                showStoreAvailability: true
            });
        },

        _createWarningConfig: function(base, validation) {
            var storeName = validation.storeDetails && validation.storeDetails.storeName 
                ? validation.storeDetails.storeName.replace('Gelmar ', '') 
                : 'your selected store';
            return Object.assign(base, {
                theme: 'teal',
                title: 'Stock Notice',
                subtitle: 'Limited availability at selected store',
                icon: 'info',
                message: '<strong>Please note:</strong> The following items are not available in sufficient quantities at ' + SecurityUtils.escapeHtml(storeName) + '. Your order should take <strong>3-5 business days.</strong>',
                showProceed: true,
                buttonText: 'Go Back',
                proceedText: 'Place Order Anyway'
            });
        },

        _createErrorConfig: function(base, validation) {
            return Object.assign(base, {
                theme: 'red',
                title: 'Order Error',
                subtitle: 'Unable to process your order',
                icon: 'error',
                message: '<strong>Error:</strong> ' + SecurityUtils.escapeHtml(validation.message || 'There was an issue processing your order.'),
                showProceed: false,
                buttonText: 'Understood'
            });
        }
    };

    /**
     * DOM Builder - secure DOM element creation with tracking
     */
    var DOMBuilder = {
        createElement: function(tag, content, attributes, isHtml) {
            var element = document.createElement(tag);
            ResourceManager.addDOMElement(element);
            
            if (content) {
                if (isHtml) {
                    element.innerHTML = content;
                } else {
                    element.textContent = content;
                }
            }
            
            if (attributes) {
                if (attributes.class) {
                    element.className = attributes.class;
                    delete attributes.class;
                }
                
                Object.keys(attributes).forEach(function(key) {
                    element.setAttribute(key, attributes[key]);
                });
            }
            
            return element;
        },

        createItemList: function(items, config) {
            var container = this.createElement('div');
            
            items.forEach(function(item, index) {
                var itemElement = DOMBuilder._createItemElement(item, config.theme);
                container.appendChild(itemElement);
            });
            
            return container;
        },

        _createItemElement: function(item, theme) {
            var itemDiv = this.createElement('div', null, {
                class: 'clear-out-item' + (theme === 'red' ? ' theme-red' : '')
            });

            var bullet = this.createElement('div', null, {
                class: 'bullet'
            });

            var contentDiv = this.createElement('div', null, {
                class: 'item-content'
            });
            
            var nameDiv = this.createElement('div', SecurityUtils.escapeHtml(item.name), {
                class: 'item-name'
            });
            
            var detailText = 'SKU: ' + SecurityUtils.escapeHtml(item.sku);
            if (item.requestedQty !== undefined) {
                detailText += ' • Order Qty: ' + SecurityUtils.sanitizeNumber(item.requestedQty);
            }
            if (item.availableQty !== undefined) {
                detailText += ' • Available Qty: ' + SecurityUtils.sanitizeNumber(item.availableQty);
            }
            
            var detailDiv = this.createElement('div', detailText, {
                class: 'item-details'
            });

            contentDiv.appendChild(nameDiv);
            contentDiv.appendChild(detailDiv);
            itemDiv.appendChild(bullet);
            itemDiv.appendChild(contentDiv);

            return itemDiv;
        }
    };

    /**
     * Enhanced Popup Manager with proper lifecycle management
     */
    var PopupManager = {
        currentPopup: null,
        proceedCallback: null,
        closeCallback: null,
        isActive: false,

        show: function(validation) {
            if (this.isActive) {
                this.hide();
            }
            
            var config = PopupConfigFactory.create(validation);
            var popup = this._createPopup(config, validation);
            
            this.currentPopup = popup;
            this.isActive = true;
            document.body.appendChild(popup);
            
            var timeoutId = ResourceManager.addTimeout(setTimeout(function() {
                if (PopupManager.currentPopup) {
                    popup.classList.add('active');
                }
            }, 50), 'popup_show_animation');
            
            this._attachEventListeners(config, validation);
        },

        hide: function() {
            if (!this.currentPopup || !this.isActive) {
                return;
            }

            var popup = this.currentPopup;
            this.isActive = false;
            
            popup.classList.remove('active');

            var timeoutId = ResourceManager.addTimeout(setTimeout(function() {
                if (popup && popup.parentNode) {
                    popup.parentNode.removeChild(popup);
                }
                PopupManager._focusOrderComment();
                PopupManager.currentPopup = null;
                PopupManager.proceedCallback = null;
                PopupManager.closeCallback = null;
            }, CONFIG.animationDuration), 'popup_hide_animation');
        },

        _createPopup: function(config, validation) {
            var popup = DOMBuilder.createElement('div', null, {
                id: config.id,
                class: 'gelmar-popup-overlay'
            });

            var content = this._createPopupContent(config, validation);
            popup.appendChild(content);

            return popup;
        },

        _createPopupContent: function(config, validation) {
            var content = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-content'
            });

            content.appendChild(this._createHeader(config));
            content.appendChild(this._createBody(config, validation));
            content.appendChild(this._createFooter(config));

            return content;
        },

        _createHeader: function(config) {
            var header = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-header' + (config.theme === 'red' ? ' theme-red' : '')
            });

            var iconContainer = DOMBuilder.createElement('div');

            var iconBox = DOMBuilder.createElement('div', this._getIcon(config.icon), {
                class: 'icon-container'
            }, true);

            var textContainer = DOMBuilder.createElement('div');
            
            var title = DOMBuilder.createElement('h3', config.title);
            var subtitle = DOMBuilder.createElement('p', config.subtitle);

            textContainer.appendChild(title);
            textContainer.appendChild(subtitle);
            iconContainer.appendChild(iconBox);
            iconContainer.appendChild(textContainer);
            header.appendChild(iconContainer);

            return header;
        },

        _createBody: function(config, validation) {
            var body = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-body'
            });

            var notice = this._createNotice(config);
            body.appendChild(notice);

            var itemsSection = this._createItemsSection(config, validation);
            body.appendChild(itemsSection);

            if (config.showStoreAvailability && validation.stockDetails) {
                var storeSection = this._createStoreAvailabilitySection(validation.stockDetails);
                if (storeSection) {
                    body.appendChild(storeSection);
                }
            }

            return body;
        },

        _createNotice: function(config) {
            var notice = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-notice' + (config.theme === 'red' ? ' theme-red' : '')
            });

            var content = DOMBuilder.createElement('div');

            var icon = DOMBuilder.createElement('div', this._getNoticeIcon(), {
                class: 'notice-icon'
            }, true);

            var message = DOMBuilder.createElement('p', config.message, {}, true);

            content.appendChild(icon);
            content.appendChild(message);
            notice.appendChild(content);

            return notice;
        },

        _createItemsSection: function(config, validation) {
            var section = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-items-section' + (config.theme === 'red' ? ' theme-red' : '')
            });

            var title = DOMBuilder.createElement('h4', null);
            var listIcon = DOMBuilder.createElement('span', this._getListIcon(), {}, true);
            var titleText = document.createTextNode('Affected Products');
            title.appendChild(listIcon);
            title.appendChild(titleText);

            var container = DOMBuilder.createElement('div');

            var items = this._getItemsFromValidation(validation);
            if (items.length > 0) {
                var itemList = DOMBuilder.createItemList(items, config);
                container.appendChild(itemList);
            } else {
                var emptyMessage = DOMBuilder.createElement('div', 'Unable to identify specific products', {
                    style: 'background: #fff5f5; border: 1px solid #fed7d7; border-radius: 8px; padding: 12px 16px; color: #c53030; text-align: center;'
                });
                container.appendChild(emptyMessage);
            }

            section.appendChild(title);
            section.appendChild(container);
            return section;
        },

        _createFooter: function(config) {
            var footer = DOMBuilder.createElement('div', null, {
                class: 'gelmar-popup-footer' + (config.showProceed ? ' has-proceed' : '')
            });

            var closeButton = this._createButton(config.buttonText, 'close', false, config.theme);
            footer.appendChild(closeButton);

            if (config.showProceed) {
                var proceedButton = this._createButton(config.proceedText, 'proceed', true, config.theme);
                footer.appendChild(proceedButton);
            }

            return footer;
        },

        _createButton: function(text, type, isPrimary, theme) {
            var buttonClass = 'gelmar-popup-button popup-button-' + type;
            if (theme === 'red' && type === 'close') {
                buttonClass += ' theme-red';
            }
            
            var button = DOMBuilder.createElement('button', text, {
                class: buttonClass
            });

            return button;
        },

        _attachEventListeners: function(config, validation) {
            var popup = this.currentPopup;
            if (!popup) return;
            
            var $popup = $(popup);
            
            $popup.off(CONFIG.eventNamespace);
            
            $popup.on('click' + CONFIG.eventNamespace, '.popup-button-close', function() {
                PopupManager.hide();
                if (PopupManager.closeCallback) {
                    PopupManager.closeCallback();
                }
            });

            $popup.on('click' + CONFIG.eventNamespace, '.popup-button-proceed', function() {
                PopupManager.hide();
                if (PopupManager.proceedCallback) {
                    PopupManager.proceedCallback();
                }
            });

            $popup.on('click' + CONFIG.eventNamespace, function(e) {
                if (e.target === popup) {
                    PopupManager.hide();
                    if (PopupManager.closeCallback) {
                        PopupManager.closeCallback();
                    }
                }
            });

            var $checkoutContainer = $('.checkout-container, .opc-wrapper');
            $checkoutContainer.off('keydown' + CONFIG.eventNamespace + '.popup');
            $checkoutContainer.on('keydown' + CONFIG.eventNamespace + '.popup', function(e) {
                if (e.keyCode === 27 && PopupManager.isActive) {
                    PopupManager.hide();
                    if (PopupManager.closeCallback) {
                        PopupManager.closeCallback();
                    }
                    e.stopPropagation();
                }
            });
        },

        _focusOrderComment: function() {
            var timeoutId = ResourceManager.addTimeout(setTimeout(function() {
                var orderComment = $('#osc_order_comment');
                if (orderComment.length) {
                    orderComment.focus();
                    $('html, body').animate({ 
                        scrollTop: orderComment.offset().top - 100 
                    }, CONFIG.scrollSpeed);
                }
            }, CONFIG.focusDelay), 'focus_order_comment');
        },

        _getItemsFromValidation: function(validation) {
            return validation.stockDetails || validation.clearOutItems || [];
        },

        _createStoreAvailabilitySection: function(stockDetails) {
            if (!stockDetails || !Array.isArray(stockDetails)) {
                return null;
            }

            var itemsWithStores = stockDetails.filter(function(item) {
                return item.availableStores && Array.isArray(item.availableStores) && item.availableStores.length > 0;
            });

            if (itemsWithStores.length === 0) {
                return null;
            }

            var section = DOMBuilder.createElement('div', null, {
                class: 'gelmar-store-availability-section'
            });

            var titleContainer = DOMBuilder.createElement('h4');

            var locationIcon = DOMBuilder.createElement('span', this._getLocationIcon(), {}, true);
            var titleText = document.createTextNode('Available at Other Locations');
            titleContainer.appendChild(locationIcon);
            titleContainer.appendChild(titleText);

            var container = DOMBuilder.createElement('div');

            itemsWithStores.forEach(function(item) {
                var itemContainer = DOMBuilder.createElement('div', null, {
                    class: 'store-item-container'
                });

                var itemName = DOMBuilder.createElement('div', null, {
                    class: 'store-item-name'
                });

                var bullet = DOMBuilder.createElement('div', null, {
                    class: 'bullet'
                });

                var nameText = document.createTextNode(SecurityUtils.escapeHtml(item.name));
                itemName.appendChild(bullet);
                itemName.appendChild(nameText);

                var storesContainer = DOMBuilder.createElement('div', null, {
                    class: 'stores-container'
                });

                item.availableStores.forEach(function(store) {
                    var storeTag = DOMBuilder.createElement('span', SecurityUtils.escapeHtml(store), {
                        class: 'gelmar-store-tag'
                    });

                    storesContainer.appendChild(storeTag);
                });

                itemContainer.appendChild(itemName);
                itemContainer.appendChild(storesContainer);
                container.appendChild(itemContainer);
            });

            section.appendChild(titleContainer);
            section.appendChild(container);
            return section;
        },

        _getIcon: function(type) {
            var icons = {
                truck: '<svg width="34" height="34" fill="#ffffff" viewBox="0 0 640 640"><path d="M53.5 245.1L110.3 131.4C121.2 109.7 143.3 96 167.6 96L472.5 96C496.7 96 518.9 109.7 529.7 131.4L586.5 245.1C590.1 252.3 592 260.2 592 268.3C592 295.6 570.8 318 544 319.9L544 512C544 529.7 529.7 544 512 544C494.3 544 480 529.7 480 512L480 320L384 320L384 496C384 522.5 362.5 544 336 544L144 544C117.5 544 96 522.5 96 496L96 319.9C69.2 318 48 295.6 48 268.3C48 260.3 49.9 252.3 53.5 245.1zM160 320L160 432C160 440.8 167.2 448 176 448L304 448C312.8 448 320 440.8 320 432L320 320L160 320z"/></svg>',
                warning: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
                info: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
                error: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>'
            };
            return icons[type] || icons.info;
        },

        _getNoticeIcon: function() {
            return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0099a8" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
        },

        _getListIcon: function() {
            return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0099a8" stroke-width="2" style="margin-right: 8px;"><path d="M16 11V7a4 4 0 0 0-8 0v4M5 9h14l1 12H4L5 9z"/></svg>';
        },

        _getLocationIcon: function() {
            return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0099a8" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
        }
    };

    /**
     * Synchronous pre-validation that BLOCKS immediately
     */
    function preValidateOrder() {
        var shippingMethod = quote.shippingMethod();
        var currentMethod = shippingMethod ? shippingMethod.carrier_code + '_' + shippingMethod.method_code : null;

        if (currentMethod === CONFIG.clickCollectMethodCode) {
            var $storeSelect = $('#osc_order_comment');
            if (!$storeSelect.val() || $storeSelect.val().trim() === '') {
                messageList.clear();
                messageList.addErrorMessage({
                    message: 'Please select a Click-n-Collect store before placing your order.'
                });
                
                $('html, body').animate({ scrollTop: 0 }, CONFIG.scrollSpeed);
                setTimeout(function() {
                    if ($storeSelect.length && $storeSelect.is(':visible')) {
                        $storeSelect.focus();
                    }
                }, CONFIG.focusDelay);
                
                return false;
            }
        }
        
        return true;
    }

    /**
     * Main mixin
     */
    return function (placeOrderAction) {
        if (!ModuleState.canInitialize()) {
            return placeOrderAction;
        }

        ModuleState.markInitialized();

        quote.shippingMethod.subscribe(function() {
            ModuleState.clearValidationCache();
            console.log('Gelmar: Shipping method changed, cleared validation cache');
        });

        quote.totals.subscribe(function() {
            ModuleState.clearValidationCache();
            console.log('Gelmar: Cart totals changed, cleared validation cache');
        });

        var $storeSelect = $('#osc_order_comment');
        $storeSelect.on('change' + CONFIG.eventNamespace, function() {
            ModuleState.clearValidationCache();
            console.log('Gelmar: Store changed, cleared validation cache');
        });

        return wrapper.wrap(placeOrderAction, function (originalAction, paymentData, messageContainer) {
            var isPayflex = quote.paymentMethod() && quote.paymentMethod().method === 'mr_partpay';
            var $payflexButton = $('button[data-bind*="mr_partpay"]');
            var masterDeferred = $.Deferred();

            if (isPayflex && $payflexButton.length) {
                $payflexButton.prop('disabled', true).addClass('disabled');
            }

            if (isPayflex && window.event) {
                window.event.stopImmediatePropagation();
                window.event.preventDefault();
            }

            if (!preValidateOrder()) {
                if (isPayflex && $payflexButton.length) {
                    $payflexButton.prop('disabled', false).removeClass('disabled');
                }
                $('body').trigger('processStop');
                return masterDeferred.reject({ 
                    message: 'Store selection required',
                    preventRetry: true 
                }).promise();
            }

            if (ModuleState.isValidating) {
                console.warn('Gelmar: Validation in progress, blocking duplicate');
                if (isPayflex && $payflexButton.length) {
                    $payflexButton.prop('disabled', false).removeClass('disabled');
                }
                $('body').trigger('processStop');
                return masterDeferred.reject({ 
                    message: 'Processing...',
                    preventRetry: true 
                }).promise();
            }

            ModuleState.clearValidationCache();
            console.log('Gelmar: Cleared validation cache -- forcing fresh validation');

            ModuleState.isValidating = true;
            $('body').trigger('processStart');

            var validationTimeout = setTimeout(function() {
                if (ModuleState.isValidating) {
                    console.error('Gelmar: Validation timeout - proceeding anyway');
                    ModuleState.isValidating = false;
                    if (isPayflex && $payflexButton.length) {
                        $payflexButton.prop('disabled', false).removeClass('disabled');
                    }
                    originalAction(paymentData, messageContainer)
                        .done(function(result) {
                            $('body').trigger('processStop');
                            masterDeferred.resolve(result);
                        })
                        .fail(function(error) {
                            $('body').trigger('processStop');
                            masterDeferred.reject(error);
                        });
                }
            }, 5000);

            clearOutValidation.validateClearOutProducts()
                .then(function (validation) {
                    clearTimeout(validationTimeout);
                    ModuleState.isValidating = false;
                    
                    if (validation.allowed && !validation.warning) {
                        ModuleState.setCachedValidation(validation);
                    }

                    if (validation.allowed) {
                        if (validation.warning && validation.reason === 'regular_stock_warning') {
                            $('body').trigger('processStop');
                            messageList.clear();
                            
                            PopupManager.proceedCallback = function() {
                                $('body').trigger('processStart');
                                originalAction(paymentData, messageContainer)
                                    .done(function(result) {
                                        $('body').trigger('processStop');
                                        masterDeferred.resolve(result);
                                    })
                                    .fail(function(error) {
                                        $('body').trigger('processStop');
                                        if (isPayflex && $payflexButton.length) {
                                            $payflexButton.prop('disabled', false).removeClass('disabled');
                                        }
                                        masterDeferred.reject(error);
                                    });
                            };
                            
                            PopupManager.closeCallback = function() {
                                $('body').trigger('processStop');
                                ModuleState.clearValidationCache();
                                masterDeferred.reject({ 
                                    message: 'User confirmation cancelled',
                                    preventRetry: true,
                                    silent: true
                                });
                            };
                            
                            PopupManager.show(validation);
                            
                        } else {
                            originalAction(paymentData, messageContainer)
                                .done(function(result) {
                                    $('body').trigger('processStop');
                                    masterDeferred.resolve(result);
                                })
                                .fail(function(error) {
                                    $('body').trigger('processStop');
                                    if (isPayflex && $payflexButton.length) {
                                        $payflexButton.prop('disabled', false).removeClass('disabled');
                                    }
                                    masterDeferred.reject(error);
                                });
                        }
                    } else {
                        $('body').trigger('processStop');
                        messageList.clear();
                        
                        if (validation.reason === 'delivery_not_allowed' || 
                            validation.reason === 'insufficient_stock' ||
                            validation.reason === 'clearout_insufficient_stock') {
                            PopupManager.show(validation);
                        } else {
                            messageList.addErrorMessage({ message: validation.message });
                            PopupManager._focusOrderComment();
                        }
                        
                        if (isPayflex) {
                            if (window.payflexWidget && typeof window.payflexWidget.reset === 'function') {
                                window.payflexWidget.reset();
                            }
                            if ($payflexButton.length) {
                                $payflexButton.prop('disabled', false).removeClass('disabled');
                            }
                        }
                        
                        masterDeferred.reject(Object.assign(validation, { 
                            preventRetry: true,
                            silent: false
                        }));
                    }
                })
                .catch(function (error) {
                    clearTimeout(validationTimeout);
                    ModuleState.isValidating = false;
                    $('body').trigger('processStop');
                    
                    console.error('Validation error:', error);
                    console.warn('Gelmar: Validation failed, proceeding anyway for safety');
                    
                    if (isPayflex && $payflexButton.length) {
                        $payflexButton.prop('disabled', false).removeClass('disabled');
                    }
                    originalAction(paymentData, messageContainer)
                        .done(function(result) {
                            masterDeferred.resolve(result);
                        })
                        .fail(function(error) {
                            $('body').trigger('processStop');
                            masterDeferred.reject(error);
                        });
                });

            return masterDeferred.promise().always(function() {
                ModuleState.isValidating = false;
                if (isPayflex && $payflexButton.length) {
                    $payflexButton.prop('disabled', false).removeClass('disabled');
                }
                $('body').trigger('processStop');
            });
        });
    };
});