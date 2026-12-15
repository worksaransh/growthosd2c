-- Two more courier platforms a brand can read its parcels from. Shiprocket and Delhivery send their parcels through the same shipments importer Prozo uses.
ALTER TYPE "DataSourceType" ADD VALUE 'shiprocket';
ALTER TYPE "DataSourceType" ADD VALUE 'delhivery';
