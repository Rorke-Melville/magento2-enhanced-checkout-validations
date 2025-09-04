define([
    'jquery',
    'Codazon_SalesPro/js/checkout/view/shipping-mixin',
    'Magento_Checkout/js/model/quote',
    'Magento_Ui/js/model/messageList',
    'Magento_Customer/js/model/customer',
    'mage/validation'
], function ($, codazonMixin, quote, messageList, customer) {
    'use strict';
    //console.log('Gelmar Shipping Mixin initialized (merged with Codazon)');
    return function (Component) {
        // Apply Codazon's original mixin
        Component = codazonMixin(Component);
        return Component.extend({
            initialize: function () {
                this._super();
                //console.log('Gelmar Shipping Mixin: triggering initial shipping methods load');
                
                // Run after UI is ready
                setTimeout(() => {
                    // Check if user is logged in and has existing addresses
                    if (customer.isLoggedIn() && quote.shippingAddress() && quote.shippingAddress().customerAddressId) {
                        //console.log('Gelmar Shipping Mixin: User is logged in with existing address, skipping collectAddress()');
                        // Just trigger the shipping info refresh for logged-in users with addresses
                        $(window).trigger('refreshShippingInfomation');
                    } else if (typeof this.collectAddress === 'function') {
                        //console.log('Gelmar Shipping Mixin: calling collectAddress() for guest or new address');
                        let result = this.collectAddress();
                        if (result && typeof result.done === 'function') {
                            result.done(() => {
                                //console.log('Gelmar Shipping Mixin: address collected, refreshing shipping info');
                                $(window).trigger('refreshShippingInfomation');
                            });
                        } else {
                            $(window).trigger('refreshShippingInfomation');
                        }
                    } else {
                        console.warn('Gelmar Shipping Mixin: collectAddress() not available');
                        // Still trigger refresh in case shipping methods need to load
                        $(window).trigger('refreshShippingInfomation');
                    }
                }, 500);

                /** -------------------------------
                 *  Click‑n‑Collect Store Validation
                 *  ------------------------------- */
                $(document).on('change', 'input[name^="ko_unique_"]', function () {
                    let selectedMethod = $(this).val();
                    let storeSelect = $('#osc_order_comment');
                    if (selectedMethod === 'flatrate_flatrate') {
                        storeSelect.attr('required', 'required');
                        storeSelect.rules('add', {
                            required: true,
                            messages: {
                                required: 'Please select a Click-n-Collect store.'
                            }
                        });
                    } else {
                        storeSelect.removeAttr('required');
                        storeSelect.rules('remove', 'required');
                    }
                });

                // Enhanced place order validation with multiple event prevention strategies
                $(document).on('click', '.action.primary.checkout', function (e) {
                    let selectedMethod = $('input[name^="ko_unique_"]:checked').val();
                    let storeSelect = $('#osc_order_comment');
                    
                    if (selectedMethod === 'flatrate_flatrate' && !storeSelect.val()) {
                        // Prevent all possible event propagation immediately
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        
                        // Clear previous messages
                        messageList.clear();
                        
                        // Add Magento-style error
                        messageList.addErrorMessage({
                            message: 'Please select a Click-n-Collect store before placing your order.'
                        });
                        
                        // Scroll to the top of the page to show the error message
                        $('html, body').animate({
                            scrollTop: 0
                        }, 500);
                        
                        // Focus the dropdown after scroll completes
                        setTimeout(() => {
                            storeSelect.focus();
                        }, 600);
                        
                        return false;
                    }
                });

                // Add a second layer of protection using event capturing (runs before bubbling)
                document.addEventListener('click', function(e) {
                    if (e.target.matches('.action.primary.checkout') || e.target.closest('.action.primary.checkout')) {
                        let selectedMethod = $('input[name^="ko_unique_"]:checked').val();
                        let storeSelect = $('#osc_order_comment');
                        
                        if (selectedMethod === 'flatrate_flatrate' && !storeSelect.val()) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.stopImmediatePropagation();
                            
                            // Clear previous messages
                            messageList.clear();
                            
                            // Add Magento-style error
                            messageList.addErrorMessage({
                                message: 'Please select a Click-n-Collect store before placing your order.'
                            });
                            
                            // Scroll to the top of the page to show the error message
                            $('html, body').animate({
                                scrollTop: 0
                            }, 500);
                            
                            // Focus the dropdown after scroll completes
                            setTimeout(() => {
                                storeSelect.focus();
                            }, 600);
                            
                            return false;
                        }
                    }
                }, true); // true enables capture phase

                // Additional safety net - disable the button temporarily when validation fails
                let originalClickHandler = null;
                $(document).on('click', '.action.primary.checkout', function (e) {
                    let selectedMethod = $('input[name^="ko_unique_"]:checked').val();
                    let storeSelect = $('#osc_order_comment');
                    let button = $(this);
                    
                    if (selectedMethod === 'flatrate_flatrate' && !storeSelect.val()) {
                        // Temporarily disable the button
                        button.prop('disabled', true).addClass('disabled');
                        
                        // Re-enable after a short delay
                        setTimeout(() => {
                            button.prop('disabled', false).removeClass('disabled');
                        }, 1000);
                    }
                });

                return this;
            }
        });
    };
});