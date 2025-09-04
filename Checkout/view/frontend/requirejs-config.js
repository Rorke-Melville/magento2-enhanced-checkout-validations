var config = {
    map: {
        '*': {
            'clearOutValidation': 'Gelmar_Checkout/js/view/validate-clear-out'
        }
    },
    deps: [
        'clearOutValidation'
    ],
    config: {
        mixins: {
            'Magento_Checkout/js/view/shipping': {
                'Gelmar_Checkout/js/view/shipping-mixin': true
            },
            'Magento_Checkout/js/action/place-order': {
                'Gelmar_Checkout/js/place-order-mixin': true
            }
        }
    }
};