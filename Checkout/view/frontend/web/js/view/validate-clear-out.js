define([
    'jquery',
    'Magento_Checkout/js/model/quote',
    'mage/storage',
    'Magento_Checkout/js/model/resource-url-manager',
    'mage/url',
    'Magento_Customer/js/customer-data'
], function ($, quote, storage, urlBuilder, url, customerData) {
    'use strict';

    // Clear Out Category IDs - easy to manage multiple categories
    var clearOutCategoryIds = [
        '360',  // Adhesives & Fillers
        '361'   // Bathroom
        // Add more category IDs here as needed:
        // '362',
        // '363',
        // etc.
    ];

    var deliveryMethodCode = 'tablerate_bestway';
    var clickCollectMethodCode = 'flatrate_flatrate';

    var storeAttributeIdMapping = {
        '20': '197',    // Springfield
        '21': '198',    // Bloemfontein
        '22': '199',    // Chatsworth
        '23': '200',    // East London
        '24': '201',    // Little Falls
        '25': '202',    // Margate
        '26': '203',    // Gqeberha (PE)
        '27': '204',    // Pietermaritzaburg
        '28': '205',    // Pinetown
        '29': '206',    // Pretoria
        '30': '207',    // Meadowdale
        '31': '208',    // Mt Edgecombe
        '32': '209',    // Centurion
        '33': '210',    // Welkom
        '36': '211',    // George
        '37': '212',    // Xavier
        '38': '213',    // Fourways
        '39': '214',    // Boksburg
        '40': '215',    // Montana
        '41': '216',    // Sandton
        '42': '217',    // Tokai
        '43': '218',    // Newmarket
        '44': '219',    // Nelspruit
        '45': '220',    // Newcastle
        '46': '221',    // Randburg
        '47': '222',    // N1 City
        '48': '223',    // Greenstone
        '49': '224',    // Kimberley
        '50': '225',    // Montague
        '51': '226',    // Hillcrest
        '52': '227',    // Umhlanga
        '53': '228',    // Nasrec
        '54': '229',    // Silver Lakes
        '55': '230',    // Richards Bay
        '56': '231',    // Willowbridge
        '57': '232',    // Arbour Crossing
        '58': '233',    // Somerset West
        '59': '234',    // Wonderpark
        '60': '235',    // Kariega (Uitenhage)
        '61': '236',    // Sunningdale
        '62': '237',    // Ballito
        '63': '291',    // Paarl
        '64': '296',    // Ottery
        '65': '297',    // Vanderbijlpark
        '66': '299',    // Princess Crossing
        '67': '300',    // Brackenfell
        '68': '302',    // Rustenburg
        '69': '301',    // Polokwane
        '70': '303',    // Tzaneen
        '71': '304'     // Bethlehem
    };

    // Helper function to check if a product is in any clear out category
    function isClearOutProduct(categoryIds) {
        if (!categoryIds || !Array.isArray(categoryIds)) {
            return false;
        }
        
        return clearOutCategoryIds.some(function(clearOutId) {
            return categoryIds.indexOf(clearOutId) !== -1;
        });
    }

    // Get ALL product IDs and SKUs from quote for reference (both clear-out and regular)
    function getAllProductInfo() {
        var quoteItems = quote.getItems();
        var clearOutProductIds = [];
        var clearOutSkus = [];
        var regularProductIds = [];
        var regularSkus = [];
        
        quoteItems.forEach(function(quoteItem) {
            if (quoteItem.product && quoteItem.product.category_ids) {
                var productId = quoteItem.product.entity_id || quoteItem.item_id || quoteItem.product_id;
                var sku = quoteItem.sku;
                
                if (isClearOutProduct(quoteItem.product.category_ids)) {
                    clearOutProductIds.push(productId);
                    clearOutSkus.push(sku);
                } else {
                    regularProductIds.push(productId);
                    regularSkus.push(sku);
                }
            }
        });
        
        return {
            clearOut: {
                productIds: clearOutProductIds,
                skus: clearOutSkus
            },
            regular: {
                productIds: regularProductIds,
                skus: regularSkus
            }
        };
    }

    // Method 1: Try to get fresh cart data from customer-data section (now for all products)
    function getCurrentCartItemsFromCustomerData() {
        var cartData = customerData.get('cart');
        var clearOutItems = [];
        var regularItems = [];
        
        if (cartData && cartData() && cartData().items) {
            var items = cartData().items;
            var productInfo = getAllProductInfo();
            
            items.forEach(function(item) {
                var currentQty = parseFloat(item.qty) || 0;
                var itemProductId = item.product_id || item.item_id;
                var itemSku = item.product_sku || item.sku;
                
                if (currentQty > 0) {
                    var itemData = {
                        name: item.name || item.product_name,
                        sku: itemSku,
                        qty: currentQty,
                        product_id: itemProductId
                    };
                    
                    // Check if this item is a clear out product
                    var isClearOut = productInfo.clearOut.productIds.indexOf(itemProductId) !== -1 || 
                                   productInfo.clearOut.skus.indexOf(itemSku) !== -1;
                    
                    if (isClearOut) {
                        clearOutItems.push(itemData);
                    } else {
                        // Check if it's a regular product
                        var isRegular = productInfo.regular.productIds.indexOf(itemProductId) !== -1 || 
                                       productInfo.regular.skus.indexOf(itemSku) !== -1;
                        if (isRegular) {
                            regularItems.push(itemData);
                        }
                    }
                }
            });
        }
        
        return {
            clearOut: clearOutItems,
            regular: regularItems
        };
    }

    // Method 2: Parse cart quantities directly from DOM (updated for all products)
    function getCurrentCartItemsFromDOM() {
        var clearOutItems = [];
        var regularItems = [];
        
        $('.cart-item, .item-info, [data-role="cart-item"]').each(function() {
            var $item = $(this);
            
            // Look for quantity input
            var $qtyInput = $item.find('input[name*="qty"], .qty input, input.qty, [data-role="cart-item-qty"]');
            var qty = 0;
            
            if ($qtyInput.length > 0) {
                qty = parseFloat($qtyInput.val()) || 0;
            }
            
            if (qty > 0) {
                // Try to extract product info
                var name = $item.find('.product-item-name, .product-name, [data-bind*="name"]').text().trim() ||
                          $item.find('a').first().text().trim() ||
                          $item.attr('data-product-name') || '';
                          
                var sku = $item.find('.product-sku, .sku, [data-bind*="sku"]').text().trim() ||
                         $item.attr('data-product-sku') || '';
                         
                var productId = $item.attr('data-product-id') || 
                               $item.find('[data-product-id]').attr('data-product-id') || '';
                
                if (name && sku) {
                    var itemData = {
                        name: name,
                        sku: sku,
                        qty: qty,
                        product_id: productId
                    };
                    
                    var productInfo = getAllProductInfo();
                    var isClearOut = productInfo.clearOut.productIds.indexOf(productId) !== -1 ||
                                   productInfo.clearOut.skus.indexOf(sku) !== -1;
                    
                    if (isClearOut) {
                        clearOutItems.push(itemData);
                    } else {
                        var isRegular = productInfo.regular.productIds.indexOf(productId) !== -1 ||
                                       productInfo.regular.skus.indexOf(sku) !== -1;
                        if (isRegular) {
                            regularItems.push(itemData);
                        }
                    }
                }
            }
        });
        
        return {
            clearOut: clearOutItems,
            regular: regularItems
        };
    }

    // Method 3: Make AJAX call to get current cart via API (updated for all products)
    function getCurrentCartItemsViaAjax() {
        return new Promise(function(resolve, reject) {
            // Force reload customer data first
            if (typeof customerData !== 'undefined' && customerData.reload) {
                customerData.reload(['cart'], true);
            }
            
            $.ajax({
                url: url.build('rest/V1/carts/mine/items'),
                type: 'GET',
                dataType: 'json',
                showLoader: false,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + (window.checkoutConfig?.quoteData?.entity_id || '')
                },
                success: function(response) {
                    var clearOutItems = [];
                    var regularItems = [];
                    var productInfo = getAllProductInfo();
                    
                    if (Array.isArray(response)) {
                        response.forEach(function(item) {
                            var currentQty = parseFloat(item.qty) || 0;
                            var itemProductId = item.product_id || item.item_id;
                            var itemSku = item.sku;
                            
                            if (currentQty > 0) {
                                var itemData = {
                                    name: item.name,
                                    sku: itemSku,
                                    qty: currentQty,
                                    product_id: itemProductId
                                };
                                
                                // Check if this item is a clear out product
                                var isClearOut = productInfo.clearOut.productIds.indexOf(itemProductId) !== -1 || 
                                               productInfo.clearOut.skus.indexOf(itemSku) !== -1;
                                
                                if (isClearOut) {
                                    clearOutItems.push(itemData);
                                } else {
                                    var isRegular = productInfo.regular.productIds.indexOf(itemProductId) !== -1 ||
                                                   productInfo.regular.skus.indexOf(itemSku) !== -1;
                                    if (isRegular) {
                                        regularItems.push(itemData);
                                    }
                                }
                            }
                        });
                    }
                    
                    resolve({
                        clearOut: clearOutItems,
                        regular: regularItems
                    });
                },
                error: function(xhr, status, error) {
                    resolve({
                        clearOut: [],
                        regular: []
                    });
                }
            });
        });
    }

    // Method 4: Force refresh customer data and wait longer (updated for all products)
    function getCurrentCartItemsWithForceRefresh() {
        return new Promise(function(resolve) {
            // Force a complete customer data refresh
            if (typeof customerData !== 'undefined') {
                customerData.invalidate(['cart']);
                customerData.reload(['cart'], true);
            }
            
            // Wait longer for the refresh to complete
            setTimeout(function() {
                var cartItems = getCurrentCartItemsFromCustomerData();
                resolve(cartItems);
            }, 500);
        });
    }

    function getCurrentCartItems() {
        return new Promise(function(resolve) {
            // Method 1: Customer data - this should have the most current quantities
            var itemsFromCustomerData = getCurrentCartItemsFromCustomerData();
            if (itemsFromCustomerData.clearOut.length > 0 || itemsFromCustomerData.regular.length > 0) {
                resolve(itemsFromCustomerData);
                return;
            }
            
            // Method 2: DOM parsing
            var itemsFromDOM = getCurrentCartItemsFromDOM();
            if (itemsFromDOM.clearOut.length > 0 || itemsFromDOM.regular.length > 0) {
                resolve(itemsFromDOM);
                return;
            }
            
            // Method 3: AJAX call to get fresh cart data
            getCurrentCartItemsViaAjax().then(function(itemsFromAjax) {
                if (itemsFromAjax.clearOut.length > 0 || itemsFromAjax.regular.length > 0) {
                    resolve(itemsFromAjax);
                    return;
                }
                
                // Method 4: Force refresh and try customer data again
                getCurrentCartItemsWithForceRefresh().then(function(itemsFromRefresh) {
                    resolve(itemsFromRefresh);
                });
            });
        });
    }

    // Keep the old function name for backwards compatibility
    function hasClearOutProducts() {
        var cartItems = quote.getItems();
        var clearOutItems = [];
        if (cartItems && cartItems.length > 0) {
            cartItems.forEach(function(item) {
                if (item.product && item.product.category_ids && 
                    isClearOutProduct(item.product.category_ids)) {
                    clearOutItems.push({
                        name: item.name,
                        sku: item.sku,
                        qty: item.qty,
                        product_id: item.product.entity_id || item.item_id || item.product_id
                    });
                }
            });
        }
        return clearOutItems;
    }

    function getCurrentShippingMethod() {
        var shippingMethod = quote.shippingMethod();
        return shippingMethod ? shippingMethod.carrier_code + '_' + shippingMethod.method_code : null;
    }

    function getSelectedStore() {
        try {
            var $orderComment = $('#osc_order_comment');
            if ($orderComment.length > 0 && $orderComment.val()) {
                var orderCommentValue = $orderComment.val();
                
                var firstCommaIndex = orderCommentValue.indexOf(',');
                if (firstCommaIndex !== -1) {
                    var storeId = orderCommentValue.substring(0, firstCommaIndex).trim();
                    
                    var collectFromIndex = orderCommentValue.indexOf('Collect from ');
                    var storeName = 'Unknown Store';
                    if (collectFromIndex !== -1) {
                        storeName = orderCommentValue.substring(collectFromIndex + 13).trim();
                    }
                    
                    return {
                        storeId: storeId,
                        storeName: storeName
                    };
                }
            }
        } catch (e) {
            console.log('Error parsing selected store:', e);
        }
        return null;
    }

    function getStoreStockAttributeId(storeId) {
        var attributeId = storeAttributeIdMapping[storeId];
        return attributeId || null;
    }

    // Updated to handle both clear-out and regular products
    function checkStoreStockViaAjax(allItems, storeId) {
        return new Promise(function(resolve, reject) {
            var stockAttributeId = getStoreStockAttributeId(storeId);
            
            if (!stockAttributeId) {
                resolve({
                    clearOut: allItems.clearOut.map(function(item) {
                        return {
                            sku: item.sku,
                            name: item.name,
                            requestedQty: item.qty,
                            availableQty: 0,
                            inStock: false,
                            hasEnoughStock: false,
                            error: 'Store configuration not found'
                        };
                    }),
                    regular: allItems.regular.map(function(item) {
                        return {
                            sku: item.sku,
                            name: item.name,
                            requestedQty: item.qty,
                            availableQty: 0,
                            inStock: false,
                            hasEnoughStock: false,
                            error: 'Store configuration not found'
                        };
                    })
                });
                return;
            }

            // Combine all items for the stock check
            var allItemsForCheck = []
                .concat(allItems.clearOut.map(function(item) {
                    return Object.assign({}, item, { type: 'clearout' });
                }))
                .concat(allItems.regular.map(function(item) {
                    return Object.assign({}, item, { type: 'regular' });
                }));

            var requestData = {
                items: allItemsForCheck.map(function(item) {
                    return {
                        product_id: item.product_id,
                        sku: item.sku,
                        name: item.name,
                        qty: item.qty,
                        type: item.type
                    };
                }),
                store_id: storeId,
                attribute_id: stockAttributeId,
                use_global_scope: true  // ADD THIS: Force use of global scope (store_id = 0)
            };

            console.log('Making AJAX request for stock check (all products):', requestData);

            $.ajax({
                url: url.build('clearout/stock/check'),
                type: 'POST',
                data: JSON.stringify(requestData),
                contentType: 'application/json',
                dataType: 'json',
                showLoader: false,
                success: function(response) {
                    if (response.success && response.stock_results) {
                        // Separate the results back into clear-out and regular
                        var clearOutResults = [];
                        var regularResults = [];
                        
                        response.stock_results.forEach(function(result) {
                            // Find the original item to determine type
                            var originalItem = allItemsForCheck.find(function(item) {
                                return item.sku === result.sku;
                            });
                            
                            if (originalItem && originalItem.type === 'clearout') {
                                clearOutResults.push(result);
                            } else {
                                regularResults.push(result);
                            }
                        });
                        
                        resolve({
                            clearOut: clearOutResults,
                            regular: regularResults
                        });
                    } else {
                        console.error('Stock check failed:', response.message);
                        resolve({
                            clearOut: allItems.clearOut.map(function(item) {
                                return {
                                    sku: item.sku,
                                    name: item.name,
                                    requestedQty: item.qty,
                                    availableQty: 0,
                                    inStock: false,
                                    hasEnoughStock: true,
                                    error: response.message || 'Stock check failed'
                                };
                            }),
                            regular: allItems.regular.map(function(item) {
                                return {
                                    sku: item.sku,
                                    name: item.name,
                                    requestedQty: item.qty,
                                    availableQty: 0,
                                    inStock: false,
                                    hasEnoughStock: true,
                                    error: response.message || 'Stock check failed'
                                };
                            })
                        });
                    }
                },
                error: function(xhr, status, error) {
                    console.error('AJAX error during stock check:', error, 'Status:', status);
                    console.error('Response:', xhr.responseText);
                    resolve({
                        clearOut: allItems.clearOut.map(function(item) {
                            return {
                                sku: item.sku,
                                name: item.name,
                                requestedQty: item.qty,
                                availableQty: 0,
                                inStock: false,
                                hasEnoughStock: true,
                                error: 'Network error during stock check'
                            };
                        }),
                        regular: allItems.regular.map(function(item) {
                            return {
                                sku: item.sku,
                                name: item.name,
                                requestedQty: item.qty,
                                availableQty: 0,
                                inStock: false,
                                hasEnoughStock: true,
                                error: 'Network error during stock check'
                            };
                        })
                    });
                }
            });
        });
    }

    return {
        // Expose category IDs and helper function for potential future use
        clearOutCategoryIds: clearOutCategoryIds,
        isClearOutProduct: isClearOutProduct,
        
        validateClearOutProducts: function () {
            return new Promise(function(resolve, reject) {
                // Get current cart items using multiple fallback methods
                getCurrentCartItems().then(function(allCartItems) {
                    console.log('validateClearOutProducts - current cart items:', allCartItems);
                    
                    var clearOutItems = allCartItems.clearOut || [];
                    var regularItems = allCartItems.regular || [];
                    
                    var shippingMethod = getCurrentShippingMethod();
                    console.log('Current shipping method:', shippingMethod);

                    // First check: Clear out products with delivery method
                    if (clearOutItems.length > 0 && shippingMethod === deliveryMethodCode) {
                        console.log('Delivery method detected with clear out products - BLOCKING');
                        resolve({
                            allowed: false,
                            message: 'Clear out products cannot be delivered. Please select Click & Collect option.',
                            reason: 'delivery_not_allowed',
                            clearOutItems: clearOutItems
                        });
                        return;
                    }

                    // Second check: Stock availability for click & collect
                    if (shippingMethod === clickCollectMethodCode) {
                        var selectedStore = getSelectedStore();
                        if (!selectedStore) {
                            if (clearOutItems.length > 0) {
                                console.log('Click & Collect selected but no store chosen - BLOCKING');
                                resolve({
                                    allowed: false,
                                    message: 'Please select a Click & Collect store for your clear out products.',
                                    reason: 'no_store_selected',
                                    clearOutItems: clearOutItems
                                });
                                return;
                            }
                            // If only regular items and no store selected, allow (delivery will handle this)
                            resolve({ allowed: true, message: 'No clear out products and no store restriction' });
                            return;
                        }

                        // Check stock for both clear-out and regular products
                        if (clearOutItems.length > 0 || regularItems.length > 0) {
                            console.log('Checking stock for store:', selectedStore.storeName, '(ID:', selectedStore.storeId + ')');
                            console.log('Clear out items:', clearOutItems.length, 'Regular items:', regularItems.length);
                            
                            checkStoreStockViaAjax(allCartItems, selectedStore.storeId)
                                .then(function(stockResults) {
                                    if (!stockResults || (!Array.isArray(stockResults.clearOut) && !Array.isArray(stockResults.regular))) {
                                        console.error('Stock results is not in expected format:', stockResults);
                                        resolve({ allowed: true, message: 'Invalid stock results format, proceeding with caution' });
                                        return;
                                    }

                                    // Check clear-out products first (these block the order)
                                    var clearOutStockIssues = (stockResults.clearOut || []).filter(function(item) {
                                        return !item.hasEnoughStock;
                                    });
                                    
                                    if (clearOutStockIssues.length > 0) {
                                        console.log('Clear-out stock validation failed:', clearOutStockIssues);
                                        resolve({
                                            allowed: false,
                                            message: 'Insufficient stock at ' + selectedStore.storeName + ' for clear out products.',
                                            reason: 'clearout_insufficient_stock',
                                            clearOutItems: clearOutItems,
                                            storeDetails: selectedStore,
                                            stockDetails: clearOutStockIssues
                                        });
                                        return;
                                    }

                                    // Check regular products (these warn but don't block)
                                    var regularStockIssues = (stockResults.regular || []).filter(function(item) {
                                        return !item.hasEnoughStock;
                                    });
                                    
                                    if (regularStockIssues.length > 0) {
                                        console.log('Regular product stock issues found (warning only):', regularStockIssues);
                                        resolve({
                                            allowed: true, // Allow the order to proceed
                                            warning: true,
                                            message: 'Some items may take longer to fulfill.',
                                            reason: 'regular_stock_warning',
                                            regularItems: regularItems,
                                            storeDetails: selectedStore,
                                            stockDetails: regularStockIssues
                                        });
                                        return;
                                    }
                                    
                                    console.log('All products have sufficient stock at selected store');
                                    resolve({ allowed: true, message: 'Stock validated successfully' });
                                })
                                .catch(function(error) {
                                    console.log('Stock check failed, allowing checkout to prevent blocking legitimate orders:', error);
                                    resolve({ allowed: true, message: 'Stock check failed, proceeding with caution' });
                                });
                            return;
                        }
                    }

                    // If no stock checking needed or delivery method for regular products only
                    console.log('No stock validation required or delivery method for regular products only');
                    resolve({ allowed: true, message: 'No validation required' });
                    
                }).catch(function(error) {
                    console.error('Error getting current cart items:', error);
                    // Fall back to original method as last resort
                    var clearOutItems = hasClearOutProducts();
                    console.log('Falling back to original quote method, found:', clearOutItems.length, 'clear-out items');
                    
                    if (clearOutItems.length === 0) {
                        resolve({ allowed: true, message: 'No clear out products (fallback)' });
                        return;
                    }

                    var shippingMethod = getCurrentShippingMethod();
                    if (shippingMethod === deliveryMethodCode) {
                        resolve({
                            allowed: false,
                            message: 'Clear out products cannot be delivered. Please select Click & Collect option.',
                            reason: 'delivery_not_allowed',
                            clearOutItems: clearOutItems
                        });
                    } else {
                        resolve({ allowed: true, message: 'Using fallback cart detection' });
                    }
                });
            });
        }
    };
});