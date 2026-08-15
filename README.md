# Order/Checkout API - Technical Test

A minimal, production-ready Node.js/TypeScript backend for Order and Checkout functionality with PostgreSQL and Prisma ORM. This project demonstrates clean architecture, transaction management, and concurrency control.

## 🎯 Project Scope

This backend focuses exclusively on:

- **Product Management**: Product catalog stored in PostgreSQL
- **Order Processing**: Creating and retrieving orders
- **Checkout**: Transaction-safe order creation with inventory management
- **Concurrency Control**: Preventing overselling through pessimistic locking

## 🏗️ Architecture

```
src/
├── main.ts                  # Application entry point
├── app.ts                   # Express app setup
├── server.ts                # Server wrapper
├── config/
│   └── index.ts            # Configuration management
├── logger/
│   └── index.ts            # Winston logger setup
├── lib/
│   └── prisma.ts           # Prisma client singleton
├── types/
│   └── order.ts            # TypeScript interfaces
├── schemas/
│   └── order.schema.ts     # Joi validation schemas
├── controllers/
│   └── order.controller.ts # Route handlers
├── services/
│   └── order.service.ts    # Business logic
├── routes/
│   └── order.routes.ts     # API routes
└── middlewares/
    └── error.middleware.ts # Error handling

prisma/
├── schema.prisma           # Database schema
└── seed.ts                 # Database seeding script
```

## 📊 Database Design

### Relational Schema

```sql
Product
├── id (PK)
├── name (VARCHAR)
├── price (BIGINT) -- Stored in cents
├── stock (INT)
├── createdAt (TIMESTAMP)
└── updatedAt (TIMESTAMP)

Order
├── id (PK)
├── totalAmount (BIGINT) -- Stored in cents
├── status (VARCHAR)
├── createdAt (TIMESTAMP)
└── updatedAt (TIMESTAMP)

OrderItem (Junction Table)
├── id (PK)
├── orderId (FK) -> Order
├── productId (FK) -> Product
├── quantity (INT)
├── unitPrice (BIGINT) -- Price at checkout time
├── subtotal (BIGINT) -- quantity * unitPrice
└── createdAt (TIMESTAMP)
```

### Key Design Decisions

1. **Prices in Cents**: All monetary values stored as `BIGINT` in cents to avoid floating-point precision issues
2. **Historical Price Storage**: `OrderItem.unitPrice` preserves the price at checkout time, not the current product price
3. **Relationships**:
   - 1 Product → N OrderItems
   - 1 Order → N OrderItems
   - Cascade delete: Deleting an order automatically deletes its items

## 🔄 Concurrency Control: Preventing Overselling

### Problem Statement

When two checkout requests process simultaneously with limited stock:

```
Stock: 1 unit
Request A: Checkout qty=1
Request B: Checkout qty=1

Without protection:
- Both requests see stock=1
- Both decrement to 0
- OVERSELLING! (Sold 2, had 1)
```

### Solution: Pessimistic Locking with Transactions

The Order Service implements **pessimistic locking** to ensure only one checkout can modify stock at a time:

```typescript
// Step 1: Lock products with SELECT FOR UPDATE
const products = await tx.$queryRaw`
  SELECT id, stock FROM "Product"
  WHERE id = ANY(${productIds}::int[])
  FOR UPDATE  // This line is KEY - locks rows until transaction ends
`;

// Step 2-5: Validate and calculate
for (const item of req.items) {
  if (availableStock < item.quantity) {
    throw new AppError(...);  // ROLLBACK happens here
  }
}

// Step 6-8: Create order and items atomically
const order = await tx.order.create(...);
const orderItems = await Promise.all([...]);

// Step 9: Decrement stock (only if no errors above)
await tx.product.update({
  where: { id: item.productId },
  data: { stock: { decrement: item.quantity } }
});
```

### How It Works

1. **SELECT FOR UPDATE**: PostgreSQL locks the product rows, preventing other transactions from modifying them
2. **Serializable Isolation Level**: Strongest isolation level ensures no phantom reads
3. **Atomic Transaction**: All-or-nothing operation - either entire checkout succeeds or everything rolls back
4. **5-second Timeout**: Prevents hung transactions from blocking indefinitely

### Timeline Example

```
Time    Request A                      Request B
----    ---------                      ---------
T0      BEGIN TRANSACTION
T1      SELECT FOR UPDATE (lock A,B)
T2      Validate stock (both OK)
T3      Create Order A                 BEGIN TRANSACTION
T4      Create OrderItems A
T5      Decrement Stock                SELECT FOR UPDATE (blocked, waiting)
T6      COMMIT                         (lock acquired)
T7                                     Validate stock (INSUFFICIENT!)
T8                                     ROLLBACK (automatic)
T9      Order A: SUCCESS               Order B: FAILED ✓
```

### Race Condition Handling

| Scenario                             | Before                | After                  | Result                   |
| ------------------------------------ | --------------------- | ---------------------- | ------------------------ |
| Concurrent checkout with 1 unit left | Both read qty=1       | One locks, one waits   | One succeeds, one fails  |
| Update conflict                      | Both try to decrement | Serializable isolation | One processed, one error |
| Transaction failure                  | Partial writes        | Automatic rollback     | Database consistency     |

## 🚀 API Endpoints

### 1. Create Order (Checkout)

**Endpoint:** `POST /api/orders`

**Request Body:**

```json
{
  "items": [
    {
      "productId": 1,
      "quantity": 2
    },
    {
      "productId": 2,
      "quantity": 1
    }
  ]
}
```

**Success Response (201):**

```json
{
  "success": true,
  "data": {
    "id": 1,
    "totalAmount": 250000,
    "status": "PENDING",
    "createdAt": "2026-08-15T10:00:00Z",
    "items": [
      {
        "productId": 1,
        "productName": "Product A",
        "quantity": 2,
        "unitPrice": 100000,
        "subtotal": 200000
      },
      {
        "productId": 2,
        "productName": "Product B",
        "quantity": 1,
        "unitPrice": 50000,
        "subtotal": 50000
      }
    ]
  }
}
```

**Error Response (400 - Insufficient Stock):**

```json
{
  "success": false,
  "message": "Insufficient stock for product 1. Available: 0, Requested: 2"
}
```

**Error Response (404 - Product Not Found):**

```json
{
  "success": false,
  "message": "Product 3 not found"
}
```

**Error Response (409 - Concurrent Checkout):**

```json
{
  "success": false,
  "message": "Concurrent checkout detected. Please retry."
}
```

### 2. Get Order Details

**Endpoint:** `GET /api/orders/:id`

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "id": 1,
    "totalAmount": 250000,
    "status": "PENDING",
    "createdAt": "2026-08-15T10:00:00Z",
    "items": [
      {
        "productId": 1,
        "productName": "Product A",
        "quantity": 2,
        "unitPrice": 100000,
        "subtotal": 200000
      }
    ]
  }
}
```

**Error Response (404 - Not Found):**

```json
{
  "success": false,
  "message": "Order not found"
}
```

### 3. Health Check

**Endpoint:** `GET /health`

**Response:**

```json
{
  "status": "ok",
  "timestamp": "2026-08-15T10:00:00Z"
}
```

## 🛠️ Setup & Installation

### Prerequisites

- Docker & Docker Compose (recommended)
- Node.js 20+ (for local development)
- PostgreSQL 15+ (if not using Docker)

### Using Docker Compose (Recommended)

```bash
# Start the application and database
docker compose up --build

# The app will be available at http://localhost:3000

# View logs
docker compose logs -f app

# Stop
docker compose down
```

### Local Development Setup

```bash
# 1. Install dependencies
npm install

# 2. Set up database URL in .env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/order_db"

# 3. Create database and run migrations
npx prisma migrate dev --name init

# 4. Seed sample data
npm run db:seed

# 5. Start development server
npm run dev

# 6. View database in Prisma Studio
npm run db:studio
```

## 📝 Environment Variables

```env
NODE_ENV=development          # development | production
PORT=3000                     # Server port
DATABASE_URL=...              # PostgreSQL connection string
LOG_LEVEL=debug               # debug | info | warn | error
```

## 📦 Available Scripts

```bash
# Development
npm run dev              # Start with hot reload

# Production
npm run compile          # Build TypeScript
npm run serve            # Run compiled code

# Database
npm run db:migrate       # Create/apply migrations
npm run db:seed          # Populate sample data
npm run db:studio        # Open Prisma Studio

# Code Quality
npm run lint             # Lint & fix code
npm run format           # Format code with Prettier
```

## 🧪 Testing the API

### Example: Test Overselling Prevention

```bash
# Terminal 1: Create first order
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "items": [{"productId": 1, "quantity": 1}]
  }'

# Terminal 2: Simultaneously create another order
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "items": [{"productId": 1, "quantity": 1}]
  }'

# Result: One succeeds (201), one fails with "Insufficient stock" (400)
```

### Example: Get Order Details

```bash
curl http://localhost:3000/api/orders/1
```

### Example: Health Check

```bash
curl http://localhost:3000/health
```

## 🔐 TypeScript & Code Quality

- **Strict Mode**: All TypeScript strict options enabled
- **No `any` Type**: Type-safe throughout
- **No `@ts-ignore`**: All types properly annotated
- **ESLint + Prettier**: Enforced code formatting

```bash
npm run lint        # Check and fix linting
npm run format      # Format code
```

## 🚨 Error Handling

The application implements comprehensive error handling:

- **Validation Errors** (400): Invalid request body or parameters
- **Not Found** (404): Resource doesn't exist
- **Conflict** (409): Concurrent transaction conflicts
- **Server Errors** (500): Internal server errors with logging

All errors include descriptive messages and proper HTTP status codes.

## 📊 Performance Considerations

1. **Connection Pooling**: Prisma manages connection pool automatically
2. **Indexing**: Database includes indexes on frequently queried fields (status, createdAt, foreign keys)
3. **Atomic Operations**: Transaction-level consistency prevents unnecessary retries
4. **Timeout Management**: 5-second max wait, 30-second transaction timeout

## 🔍 Monitoring & Logging

Winston logger captures:

- Application events (INFO)
- Errors with stack traces (ERROR)
- Database operations (DEBUG mode)
- Request/response with Morgan

Logs are stored in:

- Console: Development output
- `logs/error.log`: Errors only
- `logs/combined.log`: All logs

## 📚 Key Technologies

- **Express.js**: Web framework
- **TypeScript**: Type safety
- **Prisma ORM**: Database abstraction
- **PostgreSQL**: Relational database
- **Winston**: Logging
- **Joi**: Schema validation
- **Helmet**: Security headers
- **Docker**: Containerization

## 🎓 Learning Resources

This project demonstrates:

- Clean architecture principles
- RESTful API design
- Database transactions
- Concurrency control mechanisms
- Error handling best practices
- TypeScript strict mode
- Docker containerization
- Prisma ORM usage

## 📄 License

ISC
