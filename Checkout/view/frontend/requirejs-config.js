/**
 * Gelmar Checkout Module - RequireJS Configuration
 * 
 * Author: Rorke Melville
 * Lazy-loaded configuration to prevent interference with other modules
 */
var config = {
    // Map module aliases - only load when explicitly requested
    map: {
        '*': {
            'gelmarClearOutValidation': 'Gelmar_Checkout/js/view/validate-clear-out'
        }
    },

    // Configuration for mixins - only apply on checkout pages
    config: {
        mixins: {
            // Only extend if we're actually on checkout
            'Magento_Checkout/js/view/shipping': {
                'Gelmar_Checkout/js/view/shipping-mixin': true
            },
            'Magento_Checkout/js/action/place-order': {
                'Gelmar_Checkout/js/place-order-mixin': true
            }
        }
    }
};