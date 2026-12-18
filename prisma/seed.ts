import { PrismaClient, LocationType, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  // 1. Locations: 1 Central Warehouse + 3 Dhaka Outlets
  const warehouse = await prisma.location.upsert({
    where: { name: "Central Warehouse" },
    update: { type: LocationType.WAREHOUSE, address: "Tejgaon Industrial Area, Dhaka" },
    create: {
      name: "Central Warehouse",
      type: LocationType.WAREHOUSE,
      address: "Tejgaon Industrial Area, Dhaka",
    },
  });

  const dhanmondi = await prisma.location.upsert({
    where: { name: "Dhanmondi Outlet" },
    update: { type: LocationType.OUTLET, address: "Satmasjid Road, Dhanmondi, Dhaka" },
    create: {
      name: "Dhanmondi Outlet",
      type: LocationType.OUTLET,
      address: "Satmasjid Road, Dhanmondi, Dhaka",
    },
  });

  const banani = await prisma.location.upsert({
    where: { name: "Banani Outlet" },
    update: { type: LocationType.OUTLET, address: "Road 11, Banani, Dhaka" },
    create: {
      name: "Banani Outlet",
      type: LocationType.OUTLET,
      address: "Road 11, Banani, Dhaka",
    },
  });

  const uttara = await prisma.location.upsert({
    where: { name: "Uttara Outlet" },
    update: { type: LocationType.OUTLET, address: "Sector 7, Uttara, Dhaka" },
    create: {
      name: "Uttara Outlet",
      type: LocationType.OUTLET,
      address: "Sector 7, Uttara, Dhaka",
    },
  });

  const outlets = [dhanmondi, banani, uttara];

  // 2. Users (bcrypt-hashed password "password123")
  const passwordHash = await bcrypt.hash("password123", 10);

  const users = [
    {
      name: "CoreCraft Owner",
      email: "owner@corecraft.com",
      role: Role.OWNER,
      locationId: null,
    },
    {
      name: "Dhanmondi Manager",
      email: "dhanmondi@corecraft.com",
      role: Role.MANAGER,
      locationId: dhanmondi.id,
    },
    {
      name: "Banani Manager",
      email: "banani@corecraft.com",
      role: Role.MANAGER,
      locationId: banani.id,
    },
    {
      name: "Uttara Manager",
      email: "uttara@corecraft.com",
      role: Role.MANAGER,
      locationId: uttara.id,
    },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        passwordHash,
        role: user.role,
        locationId: user.locationId,
      },
      create: {
        name: user.name,
        email: user.email,
        passwordHash,
        role: user.role,
        locationId: user.locationId,
      },
    });
  }

  // 3. Products & Variants (3 products x 3 variants = 9 variants)
  const catalog = [
    {
      id: "prod-panjabi",
      name: "Classic Cotton Panjabi",
      category: "Panjabi",
      description: "Premium breathable cotton panjabi tailored for Dhaka weather.",
      variants: [
        { sku: "PNJ-BLK-M", size: "M", color: "Black", price: 1850 },
        { sku: "PNJ-BLK-L", size: "L", color: "Black", price: 1850 },
        { sku: "PNJ-WHT-XL", size: "XL", color: "White", price: 1950 },
      ],
    },
    {
      id: "prod-tshirt",
      name: "Essential Crewneck T-Shirt",
      category: "T-Shirt",
      description: "100% combed cotton jersey everyday crewneck tee.",
      variants: [
        { sku: "TSH-NVY-M", size: "M", color: "Navy", price: 750 },
        { sku: "TSH-NVY-L", size: "L", color: "Navy", price: 750 },
        { sku: "TSH-OLV-XL", size: "XL", color: "Olive", price: 790 },
      ],
    },
    {
      id: "prod-denim",
      name: "Slim Tapered Denim",
      category: "Denim",
      description: "Stretch selvedge-inspired slim tapered jeans.",
      variants: [
        { sku: "DNM-IND-30", size: "30", color: "Indigo", price: 2400 },
        { sku: "DNM-IND-32", size: "32", color: "Indigo", price: 2400 },
        { sku: "DNM-BLK-34", size: "34", color: "Charcoal", price: 2500 },
      ],
    },
  ];

  const createdVariants: { id: string; sku: string }[] = [];

  for (const item of catalog) {
    const product = await prisma.product.upsert({
      where: { id: item.id },
      update: {
        name: item.name,
        category: item.category,
        description: item.description,
      },
      create: {
        id: item.id,
        name: item.name,
        category: item.category,
        description: item.description,
      },
    });

    for (const v of item.variants) {
      const variant = await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: {
          productId: product.id,
          size: v.size,
          color: v.color,
          price: v.price,
        },
        create: {
          productId: product.id,
          sku: v.sku,
          size: v.size,
          color: v.color,
          price: v.price,
        },
      });
      createdVariants.push({ id: variant.id, sku: variant.sku });
    }
  }

  // 4. Initial Stock: 50 per variant in Central Warehouse, 8 per variant in outlets
  //    (except PNJ-BLK-L at Dhanmondi Outlet = 3 to demonstrate low-stock alerts)
  for (const variant of createdVariants) {
    await prisma.stock.upsert({
      where: {
        locationId_variantId: {
          locationId: warehouse.id,
          variantId: variant.id,
        },
      },
      update: { quantity: 50 },
      create: {
        locationId: warehouse.id,
        variantId: variant.id,
        quantity: 50,
      },
    });

    for (const outlet of outlets) {
      const isLowStockDemo =
        outlet.id === dhanmondi.id && variant.sku === "PNJ-BLK-L";
      const quantity = isLowStockDemo ? 3 : 8;

      await prisma.stock.upsert({
        where: {
          locationId_variantId: {
            locationId: outlet.id,
            variantId: variant.id,
          },
        },
        update: { quantity },
        create: {
          locationId: outlet.id,
          variantId: variant.id,
          quantity,
        },
      });
    }
  }

  console.log("Seeded CoreCraft Retail Ops successfully.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
