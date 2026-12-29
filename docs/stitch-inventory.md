# Release baseline 754803b — source inventory

Static inventory, not visual verification. Routes include their imported site components. Icons list Lucide and ShoppingIcon usage. Search candidates include shared controls and callers.

## Routes

- src/routes/__root.tsx — shell
- src/routes/about.tsx — info-page
- src/routes/account.tsx — account-page, shell
- src/routes/addresses.tsx — address-book, shell
- src/routes/admin.tsx — bits, shell, admin-content, order-detail
- src/routes/admin_.account.tsx — account-page, shell
- src/routes/auth.tsx — bits
- src/routes/c.$slug.tsx — inline or delegated
- src/routes/cart.tsx — bits, qty-stepper, shopping-icon
- src/routes/categories.tsx — bits, artwork, category-turn, catalog-loading, cards
- src/routes/checkout.tsx — guest-order, bits, cards, shell, checkout-section
- src/routes/contact.tsx — info-page
- src/routes/help.tsx — info-page
- src/routes/index.tsx — mobile-home
- src/routes/merchant.tsx — shop-orders, inventory-screen, shop-shell, shop-tabs, chat, staff-management, share-shop, order-list, bits, shell, upload, product-import, order-detail, barcode-scanner, barcode-label, pos, stock-actions, reports, receipt-settings
- src/routes/merchant_.account.tsx — account-page, shell
- src/routes/messages.tsx — shell, chat
- src/routes/notifications.tsx — account-layout, bits, shell, shopping-icon
- src/routes/orders.$id.tsx — shell, account-layout, order-detail
- src/routes/orders.index.tsx — guest-order, account-layout, bits, shell, order-detail, order-list
- src/routes/p.$id.tsx — bits, qty-stepper, cards, chat
- src/routes/privacy.tsx — info-page
- src/routes/receipt.$id.tsx — shell, receipt-paper, bits
- src/routes/reset-password.tsx — bits
- src/routes/search.tsx — filter-chips, shop-search-row, catalog-loading, bits, cards, browser, catalog-filters
- src/routes/shops.$slug.tsx — shop-identity, shop-feed-card, shop-location, browser, product-quick-view, bits, chat, address-label, cards
- src/routes/staff.choose.tsx — shell
- src/routes/staff.workspace.$slug.tsx — staff-page
- src/routes/terms.tsx — info-page
- src/routes/wishlist.tsx — account-layout, wishlist-content, shell

## Search

- src/components/site/browser.tsx — inspect scope
- src/components/site/chat.tsx — inspect scope
- src/components/site/home-search.tsx — inspect scope
- src/components/site/pos.tsx — inspect scope
- src/components/site/product-import.tsx — inspect scope
- src/components/site/scoped-search.tsx — inspect scope
- src/components/site/shell.tsx — inspect scope
- src/components/site/shop-directory.tsx — inspect scope
- src/components/ui/command.tsx — inspect scope
- src/routes/merchant.tsx — inspect scope
- src/routes/orders.index.tsx — inspect scope
- src/routes/search.tsx — inspect scope

## Icons

- src/components/site/account-page.tsx — Bell, ChevronRight, CircleHelp, Volume2, Languages, MapPin, FileText, Info, LogOut, MessageSquare, SunMoon, Trash2, Lock, Pencil, Store,
- src/components/site/address-book.tsx — Briefcase, Home, MapPin, Plus, Users
- src/components/site/barcode-label.tsx — Printer
- src/components/site/barcode-scanner.tsx — Camera, ScanLine
- src/components/site/bits.tsx — ArrowLeft, Baby, CookingPot, HeartPulse, Package, Pencil, Shirt, ShoppingBasket, Smartphone, Sofa, Sparkles, Tv, Utensils, ImageOff, type LucideIcon,
- src/components/site/browser.tsx — SlidersHorizontal, X, Search
- src/components/site/cards.tsx — Store
- src/components/site/catalog-filters.tsx — ChevronDown, SlidersHorizontal
- src/components/site/category-rails.tsx — ArrowRight, ChevronDown, ChevronUp
- src/components/site/chat-quick-replies.tsx — Check, Pencil, Plus, Trash2, X, Zap
- src/components/site/chat.tsx — Archive, ArchiveRestore, ChevronLeft, Mail, MailOpen, MessageCircle, MessagesSquare, MoreVertical, Pin, PinOff, Search, Send,, chat
- src/components/site/checkout-section.tsx — shop
- src/components/site/desktop-discovery.tsx — Sparkles, categories
- src/components/site/desktop-tools.tsx — Check, Globe, Monitor, Moon, Sun, saved, cart, orders, chat
- src/components/site/filter-chips.tsx — X
- src/components/site/focus-header.tsx — ArrowLeft, cart
- src/components/site/guest-checkout-preview.tsx — Phone
- src/components/site/home-banner.tsx — ArrowRight
- src/components/site/home-category-bar.tsx — categories
- src/components/site/home-search.tsx — Search, SlidersHorizontal
- src/components/site/info-page.tsx — Mail
- src/components/site/order-list.tsx — ArrowLeft, ArrowRight, ChevronRight, Store, Truck
- src/components/site/pos.tsx — Camera, History, Minus, Plus, Printer, Trash2, Ban, Maximize2, Minimize2,
- src/components/site/product-import.tsx — Download, Upload, AlertTriangle
- src/components/site/product-quick-view.tsx — ChevronRight, Minus, Plus, ShoppingCart
- src/components/site/qty-stepper.tsx — Minus, Plus
- src/components/site/reports.tsx — RefreshCw, Download, Info, CheckCircle2, AlertTriangle
- src/components/site/scoped-search.tsx — Search, SlidersHorizontal
- src/components/site/scroll-rail.tsx — ChevronLeft, ChevronRight
- src/components/site/share-shop.tsx — Copy, Download, Printer
- src/components/site/shell.tsx — Users, ArrowLeft, Check, ChevronDown, Languages, MapPin, Search, ShieldCheck, ShoppingBag, ShoppingCart, SlidersHorizontal, Store, User,, account, account, account, workspace, shop, categories, saved, orders
- src/components/site/shop-directory.tsx — Search
- src/components/site/shop-feed-card.tsx — Check, Plus, Store, UserRoundPlus, account, shop
- src/components/site/shop-identity.tsx — shop
- src/components/site/shop-location.tsx — ChevronDown, MapPin, ExternalLink
- src/components/site/shop-orders.tsx — CalendarDays
- src/components/site/shop-search-row.tsx — ChevronRight
- src/components/site/shop-tabs.tsx — Store, Package, BarChart3, orders, chat
- src/components/site/shopping-icon.tsx — Heart, LayoutGrid
- src/components/site/staff-management.tsx — UserPlus, UserCheck, UserX
- src/components/site/stock-actions.tsx — PackagePlus, ClipboardCheck, MoreHorizontal, Pencil
- src/components/site/upload.tsx — Upload, X
- src/components/ui/accordion.tsx — ChevronDown
- src/components/ui/breadcrumb.tsx — ChevronRight, MoreHorizontal
- src/components/ui/calendar.tsx — ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon
- src/components/ui/carousel.tsx — ArrowLeft, ArrowRight
- src/components/ui/checkbox.tsx — Check
- src/components/ui/command.tsx — Search
- src/components/ui/context-menu.tsx — Check, ChevronRight, Circle
- src/components/ui/date-choice.tsx — CalendarDays
- src/components/ui/dialog.tsx — X
- src/components/ui/dropdown-menu.tsx — Check, ChevronRight, Circle
- src/components/ui/input-otp.tsx — Minus
- src/components/ui/menubar.tsx — Check, ChevronRight, Circle
- src/components/ui/navigation-menu.tsx — ChevronDown
- src/components/ui/pagination.tsx — ChevronLeft, ChevronRight, MoreHorizontal
- src/components/ui/radio-group.tsx — Circle
- src/components/ui/resizable.tsx — GripVertical
- src/components/ui/select.tsx — Check, ChevronDown, ChevronUp
- src/components/ui/sheet.tsx — X
- src/components/ui/sidebar.tsx — PanelLeft
- src/lib/wishlist.tsx — Heart
- src/routes/auth.tsx — Eye, EyeOff, Check, Mail
- src/routes/cart.tsx — ChevronRight, Trash2, shop
- src/routes/categories.tsx — ArrowLeft, ChevronDown
- src/routes/merchant.tsx — Users, SlidersHorizontal, Settings2, Eye, Plus, Pencil, Trash2, Check, X, MoreHorizontal, Camera, Printer, Barcode, Share2, ChevronDown,
- src/routes/notifications.tsx — Tag, orders
- src/routes/orders.index.tsx — Receipt
- src/routes/p.$id.tsx — ChevronRight, Store
- src/routes/receipt.$id.tsx — Printer
- src/routes/reset-password.tsx — Eye, EyeOff
- src/routes/search.tsx — Search, SlidersHorizontal
- src/routes/shops.$slug.tsx — Bike, ChevronDown, Clock, MapPin, Phone, Store
- src/routes/staff.choose.tsx — Store, ChevronRight

## Findings

- site/cards puts seller below photo and clips old prices. Public shop and mobile-home intercept product links. shop-list-card indents fulfilment and shop-search-row omits it.
- market-banner.css hides the description on phones. styles.css already imports Figtree and Noto Sans Myanmar. Keep typography families and native desk breakpoint.
- site/chat has a separate customer dialog. Messages must resolve the same conversation with membership checks. Message search remains local.
- Preserve separate owner and staff operations. Review each backend action before introducing media.
