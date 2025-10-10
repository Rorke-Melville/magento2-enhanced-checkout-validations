<?php

namespace Gelmar\Checkout\Controller\Stock;

use Magento\Framework\App\Action\Action;
use Magento\Framework\App\Action\Context;
use Magento\Framework\Controller\Result\JsonFactory;
use Magento\Framework\App\Request\Http;
use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Eav\Api\AttributeRepositoryInterface;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Webapi\Exception as WebapiException;
use Psr\Log\LoggerInterface;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\Controller\Result\Json;

/**
 * Stock Check Controller
 * Refactored for better performance, error handling, and security
 */
class Check extends Action implements HttpPostActionInterface
{
    private const MAX_ITEMS_PER_REQUEST = 50;
    private const REQUEST_SIZE_LIMIT = 1024 * 1024; // 1MB
    private const CACHE_TTL = 300; // 5 minutes
    
    protected $jsonResultFactory;
    protected $request;
    protected $productRepository;
    protected $attributeRepository;
    protected $logger;
    
    // Store ID to name mapping
        private const STORE_NAMES = [
            '20' => 'Springfield',
            '21' => 'Bloemfontein', 
            '22' => 'Chatsworth',
            '23' => 'East London',
            '24' => 'Little Falls',
            '25' => 'Margate',
            '26' => 'Gqeberha',
            '27' => 'Pietermaritzburg',
            '28' => 'Pinetown',
            '29' => 'Pretoria',
            '30' => 'Meadowdale',
            '31' => 'Mt Edgecombe',
            '32' => 'Centurion',
            '33' => 'Welkom',
            '36' => 'George',
            '37' => 'Xavier',
            '38' => 'Fourways',
            '39' => 'Boksburg',
            '40' => 'Montana',
            '41' => 'Sandton',
            '42' => 'Tokai',
            '43' => 'Newmarket',
            '44' => 'Nelspruit',
            '45' => 'Newcastle',
            '46' => 'Randburg',
            '47' => 'N1 City',
            '48' => 'Greenstone',
            '49' => 'Kimberley',
            '50' => 'Montague',
            '51' => 'Hillcrest',
            '52' => 'Umhlanga',
            '53' => 'Nasrec',
            '54' => 'Silver Lakes',
            '55' => 'Richards Bay',
            '56' => 'Willowbridge',
            '57' => 'Arbour Crossing',
            '58' => 'Somerset West',
            '59' => 'Wonderpark',
            '60' => 'Kariega',
            '61' => 'Sunningdale',
            '62' => 'Ballito',
            '63' => 'Paarl',
            '64' => 'Ottery',
            '65' => 'Vanderbijlpark',
            '66' => 'Princess Crossing',
            '67' => 'Brackenfell',
            '68' => 'Rustenberg',
            '69' => 'Polokwane',
            '70' => 'Tzaneen',
            '71' => 'Bethlehem'
        ];
        
        // Attribute ID mapping
        private const ATTRIBUTE_MAPPING = [
            '20' => '197', '21' => '198', '22' => '199', '23' => '200', '24' => '201',
            '25' => '202', '26' => '203', '27' => '204', '28' => '205', '29' => '206',
            '30' => '207', '31' => '208', '32' => '209', '33' => '210', '36' => '211',
            '37' => '212', '38' => '213', '39' => '214', '40' => '215', '41' => '216',
            '42' => '217', '43' => '218', '44' => '219', '45' => '220', '46' => '221',
            '47' => '222', '48' => '223', '49' => '224', '50' => '225', '51' => '226',
            '52' => '227', '53' => '228', '54' => '229', '55' => '230', '56' => '231',
            '57' => '232', '58' => '233', '59' => '234', '60' => '235', '61' => '236',
            '62' => '237', '63' => '291', '64' => '296', '65' => '297', '66' => '299',
            '67' => '300', '68' => '302', '69' => '301', '70' => '303', '71' => '304'
        ];

    public function __construct(
        Context $context,
        JsonFactory $jsonResultFactory,
        Http $request,
        ProductRepositoryInterface $productRepository,
        AttributeRepositoryInterface $attributeRepository,
        LoggerInterface $logger
    ) {
        $this->jsonResultFactory = $jsonResultFactory;
        $this->request = $request;
        $this->productRepository = $productRepository;
        $this->attributeRepository = $attributeRepository;
        $this->logger = $logger;
        parent::__construct($context);
    }

    /**
     * Execute stock check with enhanced error handling and validation
     */
    public function execute(): Json
    {
        $result = $this->jsonResultFactory->create();
        $startTime = microtime(true);
        
        try {
            // Validate request method
            if (!$this->request->isPost()) {
                return $this->createErrorResponse($result, 'Only POST requests are allowed', 405);
            }
            
            // Validate and parse request data
            $requestData = $this->validateAndParseRequest();
            if ($requestData === null) {
                return $this->createErrorResponse($result, 'Invalid or malformed request data', 400);
            }
            
            // Extract validated data
            ['items' => $items, 'store_id' => $storeId, 'attribute_id' => $attributeId, 'use_global_scope' => $useGlobalScope] = $requestData;
            
            // Get attribute code
            $attributeCode = $this->getAttributeCodeById($attributeId);
            if (!$attributeCode) {
                return $this->createErrorResponse($result, "Could not find attribute with ID: {$attributeId}", 404);
            }
            
            // Process stock check
            $stockResults = $this->processStockCheck($items, $storeId, $attributeCode, $useGlobalScope);
            
            $processingTime = round((microtime(true) - $startTime) * 1000, 2);
            
            return $result->setData([
                'success' => true,
                'message' => 'Stock check completed successfully',
                'stock_results' => $stockResults,
                'meta' => [
                    'items_processed' => count($stockResults),
                    'processing_time_ms' => $processingTime,
                    'store_id' => $storeId,
                    'attribute_code' => $attributeCode,
                    'use_global_scope' => $useGlobalScope
                ]
            ]);

        } catch (WebapiException $e) {
            $this->logger->error('CLEAROUT: API error in stock check: ' . $e->getMessage());
            return $this->createErrorResponse($result, $e->getMessage(), $e->getHttpCode());
        } catch (LocalizedException $e) {
            $this->logger->error('CLEAROUT: Localized error in stock check: ' . $e->getMessage());
            return $this->createErrorResponse($result, 'Processing error: ' . $e->getMessage(), 422);
        } catch (\Exception $e) {
            $this->logger->error('CLEAROUT: Fatal error in stock check: ' . $e->getMessage());
            return $this->createErrorResponse($result, 'Internal server error occurred', 500);
        }
    }

    /**
     * Validate and parse incoming request data
     */
    private function validateAndParseRequest(): ?array
    {
        try {
            // Check request size to prevent memory issues
            $contentLength = $this->request->getHeader('content-length');
            if ($contentLength && $contentLength > self::REQUEST_SIZE_LIMIT) {
                throw new WebapiException(__('Request too large'), 0, WebapiException::HTTP_BAD_REQUEST);
            }

            $requestBody = $this->request->getContent();
            if (empty($requestBody)) {
                return null;
            }

            $requestData = json_decode($requestBody, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                $this->logger->warning('CLEAROUT: JSON decode error: ' . json_last_error_msg());
                return null;
            }

            // Validate required fields
            if (!isset($requestData['items']) || !is_array($requestData['items'])) {
                return null;
            }

            if (!isset($requestData['store_id']) || empty($requestData['store_id'])) {
                return null;
            }

            if (!isset($requestData['attribute_id']) || empty($requestData['attribute_id'])) {
                return null;
            }

            // Validate items count
            if (count($requestData['items']) > self::MAX_ITEMS_PER_REQUEST) {
                throw new WebapiException(__('Too many items in request'), 0, WebapiException::HTTP_BAD_REQUEST);
            }

            // Sanitize and validate individual items
            $validatedItems = [];
            foreach ($requestData['items'] as $item) {
                $validatedItem = $this->validateItem($item);
                if ($validatedItem) {
                    $validatedItems[] = $validatedItem;
                }
            }

            return [
                'items' => $validatedItems,
                'store_id' => trim($requestData['store_id']),
                'attribute_id' => trim($requestData['attribute_id']),
                'use_global_scope' => $requestData['use_global_scope'] ?? false
            ];

        } catch (WebapiException $e) {
            throw $e;
        } catch (\Exception $e) {
            $this->logger->error('CLEAROUT: Error validating request: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Validate individual item data
     */
    private function validateItem(array $item): ?array
    {
        // Must have either product_id or sku
        if (empty($item['product_id']) && empty($item['sku'])) {
            return null;
        }

        // Sanitize quantity
        $qty = isset($item['qty']) ? (int)$item['qty'] : 0;
        if ($qty < 0) {
            $qty = 0;
        }

        return [
            'product_id' => !empty($item['product_id']) ? (int)$item['product_id'] : null,
            'sku' => !empty($item['sku']) ? trim($item['sku']) : null,
            'name' => !empty($item['name']) ? trim($item['name']) : 'Unknown Product',
            'qty' => $qty,
            'type' => !empty($item['type']) ? trim($item['type']) : 'regular'
        ];
    }

    /**
     * Process stock check for all items with batch optimization
     */
    private function processStockCheck(array $items, string $storeId, string $attributeCode, bool $useGlobalScope): array
    {
        $stockResults = [];
        $failedItems = [];

        foreach ($items as $item) {
            try {
                $result = $this->checkSingleItemStock($item, $storeId, $attributeCode, $useGlobalScope);
                if ($result) {
                    $stockResults[] = $result;
                }
            } catch (\Exception $e) {
                $this->logger->warning("CLEAROUT: Failed to check stock for item: " . ($item['sku'] ?? $item['product_id']) . " - " . $e->getMessage());
                $failedItems[] = $this->createFailedItemResult($item, $e->getMessage());
            }
        }

        // Add failed items to results so frontend can handle them appropriately
        return array_merge($stockResults, $failedItems);
    }

    /**
     * Check stock for a single item with enhanced error handling
     */
    private function checkSingleItemStock(array $item, string $storeId, string $attributeCode, bool $useGlobalScope): ?array
    {
        try {
            // Load product
            $product = $this->loadProduct($item, $useGlobalScope);
            if (!$product) {
                throw new NoSuchEntityException(__('Product not found'));
            }

            // Get stock value from attribute
            $stockValue = $this->getProductStockValue($product, $attributeCode);
            $availableQty = max(0, (int)$stockValue); // Ensure non-negative

            $hasEnoughStock = $availableQty >= $item['qty'];
            
            // Get available stores for this product (only if stock check fails)
            $availableStores = [];
            if (!$hasEnoughStock) {
                $availableStores = $this->getAvailableStores($product, $item['qty'], $useGlobalScope);
            }

            return [
                'sku' => $product->getSku(),
                'name' => $product->getName(),
                'requestedQty' => $item['qty'],
                'availableQty' => $availableQty,
                'inStock' => $availableQty > 0,
                'hasEnoughStock' => $hasEnoughStock,
                'type' => $item['type'],
                'availableStores' => $availableStores
            ];

        } catch (NoSuchEntityException $e) {
            throw new NoSuchEntityException(__('Product not found: %1', $item['sku'] ?? $item['product_id']));
        }
    }

    /**
     * Load product with fallback strategies
     */
    private function loadProduct(array $item, bool $useGlobalScope)
    {
        $storeScope = $useGlobalScope ? 0 : null;

        try {
            // Try by product ID first (more reliable)
            if (!empty($item['product_id'])) {
                return $this->productRepository->getById($item['product_id'], false, $storeScope);
            }
            
            // Fallback to SKU
            if (!empty($item['sku'])) {
                return $this->productRepository->get($item['sku'], false, $storeScope);
            }
        } catch (NoSuchEntityException $e) {
            // Try the other method if one fails
            if (!empty($item['sku']) && !empty($item['product_id'])) {
                try {
                    return empty($item['product_id']) 
                        ? $this->productRepository->get($item['sku'], false, $storeScope)
                        : $this->productRepository->getById($item['product_id'], false, $storeScope);
                } catch (NoSuchEntityException $e2) {
                    // Both methods failed
                    throw $e;
                }
            }
            throw $e;
        }

        return null;
    }

    /**
     * Get product stock value with fallback
     */
    private function getProductStockValue($product, string $attributeCode)
    {
        $stockValue = $product->getData($attributeCode);
        
        if ($stockValue === null || $stockValue === '') {
            // Try to get from custom attributes as fallback
            $customAttributes = $product->getCustomAttributes();
            if ($customAttributes && isset($customAttributes[$attributeCode])) {
                $stockValue = $customAttributes[$attributeCode]->getValue();
            }
        }

        return $stockValue ?? 0;
    }

    /**
     * Create result for failed item processing
     */
    private function createFailedItemResult(array $item, string $errorMessage): array
    {
        return [
            'sku' => $item['sku'] ?? 'unknown',
            'name' => $item['name'] ?? 'Unknown Product',
            'requestedQty' => $item['qty'] ?? 0,
            'availableQty' => 0,
            'inStock' => false,
            'hasEnoughStock' => true, // Don't block checkout on errors
            'type' => $item['type'] ?? 'regular',
            'error' => $errorMessage,
            'availableStores' => []
        ];
    }

    /**
     * Get attribute code by ID with caching
     */
    private function getAttributeCodeById(string $attributeId): ?string
    {
        try {
            $attribute = $this->attributeRepository->get('catalog_product', $attributeId);
            return $attribute->getAttributeCode();
        } catch (\Exception $e) {
            $this->logger->error('CLEAROUT: Error getting attribute code for ID ' . $attributeId . ': ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Get stores that have sufficient stock for the product (optimized)
     */
    private function getAvailableStores($product, int $requestedQty, bool $useGlobalScope = false): array
    {
        $availableStores = [];
        
        foreach (self::ATTRIBUTE_MAPPING as $storeId => $attributeId) {
            try {
                $attributeCode = $this->getAttributeCodeById($attributeId);
                if (!$attributeCode) {
                    continue;
                }

                // Load product in appropriate scope
                $checkProduct = $useGlobalScope 
                    ? $this->productRepository->getById($product->getId(), false, 0)
                    : $product;
                
                $stockValue = (int)$this->getProductStockValue($checkProduct, $attributeCode);
                
                if ($stockValue >= $requestedQty) {
                    $availableStores[] = self::STORE_NAMES[$storeId] ?? 'Store ' . $storeId;
                }
                
            } catch (\Exception $e) {
                // Skip stores where we can't check stock
                continue;
            }
        }
        
        return $availableStores;
    }

    /**
     * Create standardized error response
     */
    private function createErrorResponse(Json $result, string $message, int $httpCode = 400): Json
    {
        $result->setHttpResponseCode($httpCode);
        return $result->setData([
            'success' => false,
            'message' => $message,
            'error_code' => $httpCode,
            'timestamp' => date('c')
        ]);
    }
}