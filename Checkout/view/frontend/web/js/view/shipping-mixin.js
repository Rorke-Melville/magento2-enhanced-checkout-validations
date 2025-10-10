/**
 * Gelmar Checkout - Shipping Mixin
 * 
 * Author: Rorke Melville
 *
 */
define([
    'jquery',
    'Codazon_SalesPro/js/checkout/view/shipping-mixin',
    'Magento_Checkout/js/model/quote',
    'Magento_Ui/js/model/messageList',
    'Magento_Customer/js/model/customer',
    'mage/validation'
], function ($, codazonMixin, quote, messageList, customer) {
    'use strict';

    // Early exit if not on checkout page
    if (!window.location.pathname.includes('/checkout/')) {
        return function(Component) {
            return codazonMixin ? codazonMixin(Component) : Component; // Apply base mixin only
        };
    }

    /**
     * Configuration constants
     */
    var CONFIG = {
        clickCollectMethodCode: 'flatrate_flatrate',
        validationDelay: 100,
        scrollAnimationSpeed: 500,
        focusDelay: 600,
        eventNamespace: '.gelmarShippingValidation'
    };

    /**
     * Instance management to prevent multiple bindings
     */
    var InstanceManager = {
        activeInstances: new Set(),
        globalHandlersAttached: false,
        
        register: function(instance) {
            this.activeInstances.add(instance);
        },
        
        unregister: function(instance) {
            this.activeInstances.delete(instance);
        },
        
        isAnyInstanceActive: function() {
            return this.activeInstances.size > 0;
        },
        
        cleanup: function() {
            this.activeInstances.clear();
            this.globalHandlersAttached = false;
        }
    };

    /**
     * Enhanced UI Helper functions with error handling
     */
    var UIHelpers = {
        scrollToTop: function() {
            try {
                $('html, body').animate({ scrollTop: 0 }, CONFIG.scrollAnimationSpeed);
            } catch (error) {
                console.warn('Gelmar: Error scrolling to top:', error);
                window.scrollTo(0, 0); // Fallback
            }
        },

        focusStoreSelect: function() {
            var timeoutId = setTimeout(function() {
                try {
                    var $storeSelect = $('#osc_order_comment');
                    if ($storeSelect.length && $storeSelect.is(':visible')) {
                        $storeSelect.focus();
                    }
                } catch (error) {
                    console.warn('Gelmar: Error focusing store select:', error);
                }
            }, CONFIG.focusDelay);

            return timeoutId;
        },

        showStoreSelectionError: function() {
            try {
                messageList.clear();
                messageList.addErrorMessage({
                    message: 'Please select a Click-n-Collect store before placing your order.'
                });
                
                UIHelpers.scrollToTop();
                UIHelpers.focusStoreSelect();
            } catch (error) {
                console.error('Gelmar: Error showing store selection error:', error);
            }
        },

        getSelectedShippingMethod: function() {
            try {
                var $selected = $('.checkout-shipping-method input[type="radio"]:checked, input[name^="ko_unique_"]:checked');
                return $selected.length > 0 ? $selected.val() : null;
            } catch (error) {
                console.warn('Gelmar: Error getting selected shipping method:', error);
                return null;
            }
        },

        getStoreSelectElement: function() {
            return $('#osc_order_comment');
        },

        isStoreSelectionRequired: function() {
            try {
                var method = UIHelpers.getSelectedShippingMethod();
                var $storeSelect = UIHelpers.getStoreSelectElement();
                // Block if Click-n-Collect is selected but no store chosen (regardless of products in cart)
                return method === CONFIG.clickCollectMethodCode && (!$storeSelect.val() || $storeSelect.val().trim() === '');
            } catch (error) {
                console.warn('Gelmar: Error checking store selection requirement:', error);
                return false;
            }
        },

        isClickCollectSelected: function() {
            try {
                var method = UIHelpers.getSelectedShippingMethod();
                return method === CONFIG.clickCollectMethodCode;
            } catch (error) {
                console.warn('Gelmar: Error checking Click-n-Collect selection:', error);
                return false;
            }
        }
    };

    /**
     * Enhanced Validation Handler with scoped events and cleanup
     */
    var ValidationHandler = {
        _initialized: false,
        _boundSelectors: new Set(),
        _timeouts: new Map(),
        _instance: null,

        init: function(componentInstance) {
            if (ValidationHandler._initialized) {
                return;
            }

            ValidationHandler._instance = componentInstance;
            ValidationHandler._setupValidationHandlers();
            ValidationHandler._initialized = true;
        },

        cleanup: function() {
            try {
                // Clear all timeouts
                ValidationHandler._timeouts.forEach(function(timeoutId, name) {
                    clearTimeout(timeoutId);
                });
                ValidationHandler._timeouts.clear();

                // Remove scoped event listeners
                ValidationHandler._boundSelectors.forEach(function(selector) {
                    var $checkoutContainer = $('.checkout-container, .opc-wrapper');
                    $checkoutContainer.off(CONFIG.eventNamespace, selector);
                });

                // Remove global document handlers if no instances remain
                if (!InstanceManager.isAnyInstanceActive()) {
                    $(document).off(CONFIG.eventNamespace);
                }

                ValidationHandler._boundSelectors.clear();
                ValidationHandler._initialized = false;
                ValidationHandler._instance = null;

            } catch (error) {
                console.error('Gelmar: Error during validation cleanup:', error);
            }
        },

        _setupValidationHandlers: function() {
            ValidationHandler._setupShippingMethodValidation();
            ValidationHandler._setupOrderButtonValidation();
        },

        _setupShippingMethodValidation: function() {
            var selector = 'input[name^="ko_unique_"], .checkout-shipping-method input[type="radio"]';
            var $checkoutContainer = $('.checkout-container, .opc-wrapper');
            
            if ($checkoutContainer.length === 0) {
                console.warn('Gelmar: Checkout container not found, using document for events');
                $checkoutContainer = $(document);
            }
            
            // Remove any existing handlers first
            $checkoutContainer.off('change' + CONFIG.eventNamespace, selector);
            
            // Attach new handler with namespace
            $checkoutContainer.on('change' + CONFIG.eventNamespace, selector, function(e) {
                try {
                    ValidationHandler._handleShippingMethodChange($(this));
                } catch (error) {
                    console.error('Gelmar: Error handling shipping method change:', error);
                }
            });
            
            ValidationHandler._boundSelectors.add(selector);
        },

        _setupOrderButtonValidation: function() {
            var selector = '.action.primary.checkout, .checkout-agreements .action.primary, button[type="submit"]';
            var $checkoutContainer = $('.checkout-container, .opc-wrapper');
            
            if ($checkoutContainer.length === 0) {
                $checkoutContainer = $(document);
            }
            
            // Remove any existing handlers first
            $checkoutContainer.off('click' + CONFIG.eventNamespace, selector);
            $checkoutContainer.off('submit' + CONFIG.eventNamespace);
            
            // Attach click handler
            $checkoutContainer.on('click' + CONFIG.eventNamespace, selector, function(e) {
                return ValidationHandler._handleOrderButtonClick(e, $(this));
            });
            
            // Also catch form submissions (for payment methods that submit forms)
            $checkoutContainer.on('submit' + CONFIG.eventNamespace, 'form', function(e) {
                if (UIHelpers.isStoreSelectionRequired()) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    UIHelpers.showStoreSelectionError();
                    return false;
                }
            });
            
            ValidationHandler._boundSelectors.add(selector);
        },

        _handleShippingMethodChange: function($element) {
            var $storeSelect = UIHelpers.getStoreSelectElement();
            var selectedMethod = $element.val();

            if (selectedMethod === CONFIG.clickCollectMethodCode) {
                ValidationHandler._enableStoreValidation($storeSelect);
            } else {
                ValidationHandler._disableStoreValidation($storeSelect);
            }
        },

        _enableStoreValidation: function($storeSelect) {
            if ($storeSelect.length === 0) return;

            try {
                $storeSelect.attr('required', 'required');
                
                // Only add validation rules if validation is initialized
                if ($storeSelect.data('mageValidation')) {
                    $storeSelect.rules('add', {
                        required: true,
                        messages: {
                            required: 'Please select a Click-n-Collect store.'
                        }
                    });
                }
            } catch (error) {
                console.warn('Gelmar: Error enabling store validation:', error);
            }
        },

        _disableStoreValidation: function($storeSelect) {
            if ($storeSelect.length === 0) return;

            try {
                $storeSelect.removeAttr('required');
                
                if ($storeSelect.data('mageValidation')) {
                    $storeSelect.rules('remove', 'required');
                }
            } catch (error) {
                console.warn('Gelmar: Error disabling store validation:', error);
            }
        },

        _handleOrderButtonClick: function(e, $button) {
            if (!UIHelpers.isStoreSelectionRequired()) {
                return true; // Allow the order to proceed
            }

            // Prevent order placement
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            // Add visual feedback
            $button.addClass('disabled').attr('disabled', true);
            
            // Show error and focus store selector
            UIHelpers.showStoreSelectionError();

            // Re-enable button after a delay
            var timeoutId = setTimeout(function() {
                $button.removeClass('disabled').removeAttr('disabled');
            }, 2000);
            
            ValidationHandler._timeouts.set('button_reenable', timeoutId);

            return false;
        }
    };

    /**
     * Shipping Service
     */
    var ShippingService = {
        _instance: null,

        init: function(componentInstance) {
            ShippingService._instance = componentInstance;
        },

        handleInitialLoad: function() {
            try {
                
                if (customer.isLoggedIn() && quote.shippingAddress() && quote.shippingAddress().customerAddressId) {
                    // Just trigger the shipping info refresh for logged-in users with addresses
                    $(window).trigger('refreshShippingInfomation');
                } else if (ShippingService._instance && typeof ShippingService._instance.collectAddress === 'function') {
                    // Call collectAddress() for guest or new address
                    var result = ShippingService._instance.collectAddress();
                    if (result && typeof result.done === 'function') {
                        result.done(function() {
                            $(window).trigger('refreshShippingInfomation');
                        });
                    } else {
                        $(window).trigger('refreshShippingInfomation');
                    }
                } else {
                    // Still trigger refresh in case shipping methods need to load
                    $(window).trigger('refreshShippingInfomation');
                }
            } catch (error) {
                console.error('Gelmar: Error handling initial load:', error);
                // Fallback
                $(window).trigger('refreshShippingInfomation');
            }
        },

        cleanup: function() {
            ShippingService._instance = null;
        }
    };

    /**
     * Main mixin return function with enhanced error handling
     */
    return function (Component) {
        try {
            // Apply Codazon's original mixin first
            Component = codazonMixin ? codazonMixin(Component) : Component;
        } catch (error) {
            console.error('Gelmar: Error applying Codazon mixin:', error);
            // Continue with base Component if Codazon mixin fails
        }
        
        return Component.extend({
            initialize: function () {
                try {
                    this._super();
                    
                    // Register this instance
                    InstanceManager.register(this);
                    
                    // Initialize shipping service with component instance
                    ShippingService.init(this);
                    
                    // Initialize our validation system
                    ValidationHandler.init(this);
                    
                    // Handle initial shipping methods load
                    var self = this;
                    setTimeout(function() {
                        ShippingService.handleInitialLoad();
                    }, 500);
                    
                } catch (error) {
                    console.error('Gelmar: Error initializing shipping mixin:', error);
                    // Still call super to ensure base functionality
                    try {
                        this._super();
                    } catch (superError) {
                        console.error('Gelmar: Error calling super initialize:', superError);
                    }
                }
                
                return this;
            },

            /**
             * Enhanced cleanup when component is destroyed
             */
            destroy: function() {
                try {
                    // Unregister this instance
                    InstanceManager.unregister(this);
                    
                    // Clean up validation handlers
                    ValidationHandler.cleanup();
                    
                    // Clean up shipping service
                    ShippingService.cleanup();
                    
                    // Clean up instance manager if this was the last instance
                    if (!InstanceManager.isAnyInstanceActive()) {
                        InstanceManager.cleanup();
                    }
                    
                } catch (error) {
                    console.error('Gelmar: Error during shipping mixin destruction:', error);
                }
                
                try {
                    this._super();
                } catch (error) {
                    console.error('Gelmar: Error calling super destroy:', error);
                }
            },

            /**
             * Override collectAddress
             */
            collectAddress: function() {
                var result;
                
                try {
                    result = this._super();
                } catch (error) {
                    console.error('Gelmar: Error in super collectAddress:', error);
                    return $.Deferred().reject(error).promise();
                }
                
                // Direct trigger after collectAddress
                try {
                    if (result && typeof result.done === 'function') {
                        result.done(function() {
                            $(window).trigger('refreshShippingInfomation');
                        });
                    } else {
                        $(window).trigger('refreshShippingInfomation');
                    }
                } catch (error) {
                    console.error('Gelmar: Error setting up address collection callback:', error);
                    // Fallback refresh
                    $(window).trigger('refreshShippingInfomation');
                }
                
                return result;
            }
        });
    };
});