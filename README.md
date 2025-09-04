# Gelmar_Checkout

A comprehensive Magento 2 module that provides advanced checkout validation for e-commerce stores with physical locations and special product categories.

## Overview

Gelmar_Checkout combines two essential business validation rules into a unified checkout experience:

1. **Clear-Out Product Management** - Enforces collection-only policies for special clearance items
2. **Store-Specific Stock Validation** - Validates inventory levels across multiple store locations

## Features

### Clear-Out Product Validation
- **Category-Based Detection**: Automatically identifies clear-out products by category ID
- **Shipping Method Enforcement**: Prevents delivery of collection-only items
- **Real-Time Stock Checking**: Validates store-specific inventory for clear-out products
- **Multi-Store Support**: Checks stock across 50+ store locations

### Enhanced User Experience
- **Dynamic Popup Notifications**: Beautiful, responsive modal dialogs for validation errors
- **Detailed Stock Information**: Shows available quantities and alternative store locations
- **Progressive Validation**: Different handling for blocking errors vs. warnings
- **Smart Fallback**: Multiple methods to detect current cart state

### Technical Features
- **AJAX Stock Validation**: Real-time inventory checking via REST API
- **Store Attribute Mapping**: Configurable store-to-attribute relationships
- **Global Scope Support**: Handles both store-specific and global inventory scopes
- **Error Recovery**: Graceful handling of network issues and validation failures

## Installation

1. Copy the module to your Magento installation:
```bash
app/code/Gelmar/Checkout/
```

2. Enable the module:
```bash
php bin/magento module:enable Gelmar_Checkout
php bin/magento setup:upgrade
php bin/magento setup:di:compile
php bin/magento cache:clean
```

## Configuration

### Clear-Out Categories
Edit the category IDs in `view/frontend/web/js/view/validate-clear-out.js`:

```javascript
var clearOutCategoryIds = [
    '360',  // Adhesives & Fillers
    '361',  // Bathroom
    // Add more category IDs as needed
];
```

### Store Attribute Mapping
Configure store-to-attribute mapping in the same file:

```javascript
var storeAttributeIdMapping = {
    '20': '197',    // Springfield
    '21': '198',    // Bloemfontein
    // Add your store mappings
};
```

### Shipping Methods
The module recognizes these shipping method codes:
- **Delivery**: `tablerate_bestway`
- **Click & Collect**: `flatrate_flatrate`

Update these in the configuration if your store uses different codes.

## How It Works

### Validation Flow
1. **Product Detection**: Scans cart items for clear-out products based on category
2. **Shipping Method Check**: Validates shipping method against product requirements
3. **Store Selection**: Ensures a collection store is selected for applicable items
4. **Stock Validation**: Performs real-time stock checking via AJAX
5. **User Feedback**: Displays appropriate popups or warnings

### Clear-Out Product Rules
- **Delivery Blocked**: Clear-out products cannot use delivery shipping
- **Store Required**: Must select a Click & Collect store
- **Stock Enforcement**: Order blocked if insufficient store stock
- **Alternative Stores**: Shows other locations with available stock

### Regular Product Handling
- **Stock Warnings**: Shows warnings but allows order to proceed
- **Warehouse Fulfillment**: Mentions 3-5 business day fulfillment for out-of-stock items
- **Flexible Validation**: Less restrictive than clear-out products

## File Structure

```
Gelmar/Checkout/
├── Controller/Stock/
│   └── Check.php                     # AJAX stock validation endpoint
├── etc/frontend/
│   └── routes.xml                    # Route configuration
├── view/frontend/
│   ├── requirejs-config.js           # Module dependencies and mixins  
│   └── web/js/
│       ├── place-order-mixin.js      # Order placement interceptor
│       ├── view/shipping-mixin.js    # Shipping method override
│       └── view/validate-clear-out.js # Core validation logic
└── README.md
```

## API Endpoints

### POST /clearout/stock/check
Validates stock levels for cart items at specific stores.

**Request:**
```json
{
    "items": [
        {
            "product_id": "123",
            "sku": "PRODUCT-SKU",
            "name": "Product Name",
            "qty": 2
        }
    ],
    "store_id": "20",
    "attribute_id": "197",
    "use_global_scope": true
}
```

**Response:**
```json
{
    "success": true,
    "stock_results": [
        {
            "sku": "PRODUCT-SKU",
            "name": "Product Name",
            "requestedQty": 2,
            "availableQty": 5,
            "inStock": true,
            "hasEnoughStock": true,
            "availableStores": ["Springfield", "Bloemfontein"]
        }
    ]
}
```

## Customization

### Adding New Categories
To add new clear-out categories, update the `clearOutCategoryIds` array in the validation file.

### Store Mappings
Add new store locations by extending the `storeAttributeIdMapping` object with store ID to attribute ID pairs.

### Popup Styling
The module includes comprehensive popup styling. Customize colors, gradients, and layouts by modifying the `getPopupConfig()` function.

## Troubleshooting

### Common Issues

**Stock validation not working:**
- Verify store attribute mapping is correct
- Check that product attributes exist in Magento
- Ensure AJAX endpoint is accessible

**Popup not displaying:**
- Check browser console for JavaScript errors
- Verify RequireJS dependencies are loading
- Ensure jQuery is available

**Clear-out detection failing:**
- Confirm product category assignments
- Verify category IDs in configuration
- Check product data availability in quote

### Debug Information
The stock validation endpoint includes debug information in responses:
```json
{
    "debug": {
        "store_id": "20",
        "attribute_id": "197",
        "attribute_code": "store_20_stock",
        "use_global_scope": true,
        "items_processed": 3
    }
}
```

## Requirements

- **Magento Version**: 2.3.x - 2.4.x
- **PHP**: 7.4+ or 8.x
- **Dependencies**: 
  - Magento_Checkout
  - Magento_Customer
  - Magento_Catalog
  - Magento_Eav

## License

This module is proprietary software developed for Gelmar stores. All rights reserved.

## Support

For technical support or feature requests, please contact the development team.
