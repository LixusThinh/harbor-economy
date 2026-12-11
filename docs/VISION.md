NGOÀI PHẠM VI v0.5 — chỉ là định hướng dài hạn, KHÔNG triển khai

Project Specification – Maritime Economic Simulation & Strategy Game
1. Project Vision
Tôi muốn phát triển một game indie thuộc thể loại Economic Simulation, City Building, Resource Management và Maritime Trade Strategy, lấy cảm hứng từ chiều sâu mô phỏng kinh tế của Anno 1800.
Sản phẩm không nhằm sao chép Anno 1800 về đồ họa, tài sản, giao diện hay nội dung, mà tập trung tái hiện và mở rộng các nguyên lý kinh tế, logistics và quản trị chuỗi cung ứng của một nền kinh tế hàng hải.
Người chơi sẽ xây dựng, quản lý và phát triển một đế chế kinh tế trên một thế giới gồm nhiều hòn đảo có đặc điểm địa lý, tài nguyên, dân cư và năng lực sản xuất khác nhau.
Triết lý phát triển:

* Simulation-first, graphics-second.
* Easy to learn, hard to master.
* System-driven gameplay.
* Emergent gameplay.
* Modular and scalable architecture.
* Economic depth over graphical fidelity.
* Hạn chế các cơ chế được script cứng, ưu tiên hành vi phát sinh từ sự tương tác giữa các hệ thống.

2. Core Gameplay Loop
Gameplay chính được tổ chức theo vòng lặp:

1. Khám phá và khai thác các hòn đảo.
2. Xây dựng khu dân cư và cơ sở hạ tầng.
3. Khai thác tài nguyên thiên nhiên.
4. Xây dựng chuỗi sản xuất.
5. Chuyên môn hóa nền kinh tế từng đảo.
6. Thiết lập tuyến vận tải hàng hải.
7. Phân phối nguyên liệu và thành phẩm.
8. Đáp ứng nhu cầu dân cư.
9. Tạo doanh thu và tích lũy vốn.
10. Tái đầu tư, mở rộng công nghiệp và thương mại.
11. Giải quyết các điểm nghẽn kinh tế phát sinh trong quá trình mở rộng.

Mỗi quyết định của người chơi phải có tác động trực tiếp hoặc gián tiếp đến các thành phần khác của nền kinh tế.
3. World and Island System
Thế giới được biểu diễn dưới dạng một tập hợp các hòn đảo kết nối thông qua mạng lưới hàng hải.
Mỗi hòn đảo có:

* Diện tích đất xây dựng hữu hạn.
* Đặc điểm địa hình.
* Điều kiện khí hậu.
* Độ màu mỡ của đất.
* Tài nguyên thiên nhiên.
* Trữ lượng khoáng sản.
* Dân số và lực lượng lao động.
* Năng lực sản xuất.
* Năng lực lưu trữ.
* Cơ sở hạ tầng.
* Năng lực cảng biển.
* Nhu cầu tiêu thụ nội địa.
* Mức độ phát triển kinh tế.
* Ô nhiễm môi trường.

Không có hòn đảo nào sở hữu lợi thế tuyệt đối trong mọi lĩnh vực.
Thiết kế này phải thúc đẩy chuyên môn hóa sản xuất và sự phụ thuộc kinh tế giữa các đảo.
Người chơi có thể phát triển:

* Agricultural Islands.
* Industrial Islands.
* Mining Islands.
* Commercial Islands.
* Residential Islands.
* Logistics Hubs.
* Financial Centers.

Các chức năng này phải phát sinh từ quyết định xây dựng của người chơi, không phải các lớp đảo được định nghĩa cứng.
4. Economic Simulation Engine
Đây là thành phần quan trọng nhất của sản phẩm.
Hệ thống kinh tế phải mô phỏng các nguyên lý:

* Supply and Demand.
* Comparative Advantage.
* Opportunity Cost.
* Economies of Scale.
* Division of Labor.
* Capital Accumulation.
* Resource Scarcity.
* Market Competition.
* Supply Chain Dependencies.
* Theory of Constraints.
* Economic Interdependence.

4.1 Resource System
Mỗi loại hàng hóa cần có các thuộc tính:

* Resource ID.
* Category.
* Base Value.
* Production Requirements.
* Consumption Requirements.
* Storage Requirements.
* Transportation Characteristics.
* Market Demand.
* Market Supply.
* Current Market Price.

Phân loại tài nguyên:

* Raw Materials.
* Agricultural Products.
* Intermediate Goods.
* Consumer Goods.
* Industrial Goods.
* Construction Materials.
* Luxury Goods.
* Energy Resources.

Tất cả tài nguyên phải tồn tại trong một hệ thống tồn kho nhất quán. Không được tự sinh hoặc biến mất nếu không có một sự kiện kinh tế tương ứng.
4.2 Production System
Mỗi công trình sản xuất hoạt động dựa trên:

* Input resources.
* Output resources.
* Production cycle.
* Workforce requirements.
* Energy requirements.
* Maintenance costs.
* Production efficiency.
* Storage capacity.
* Infrastructure availability.

Ví dụ:
Iron Ore + Coal → Steel
Steel + Wood → Machinery
Machinery → Agricultural Productivity Improvement
Cotton → Textile → Clothing
Wheat → Flour → Bread
Các chuỗi sản xuất phải được biểu diễn dưới dạng dependency graph.
Nếu một nguyên liệu đầu vào bị thiếu, toàn bộ chuỗi sản xuất phía sau có thể bị suy giảm hoặc đình trệ.
Năng suất sản xuất không được là một giá trị cố định tuyệt đối mà phụ thuộc vào lao động, công nghệ, năng lượng, nguyên liệu và cơ sở hạ tầng.
4.3 Population and Labor System
Dân cư không chỉ là một chỉ số phục vụ việc mở khóa công trình mà phải là một thành phần thực sự của nền kinh tế.
Phân tầng dân cư theo trình độ và chức năng kinh tế:

* Farmers.
* Workers.
* Artisans.
* Engineers.
* Capitalists.

Mỗi nhóm có:

* Basic needs.
* Advanced needs.
* Luxury needs.
* Income.
* Consumption rate.
* Workforce contribution.
* Education level.
* Happiness.
* Tax contribution.
* Migration behavior.

Khi nhu cầu được đáp ứng, dân cư có thể tăng trưởng hoặc chuyển sang tầng lớp cao hơn nếu đủ điều kiện.
Khi nhu cầu không được đáp ứng:

* Happiness suy giảm.
* Năng suất lao động giảm.
* Nguồn thu thuế suy giảm.
* Dân cư có thể di cư.
* Công trình có thể thiếu lao động.

Việc nâng cấp tầng lớp dân cư phải tạo ra cả lợi ích và chi phí cơ hội, chẳng hạn tăng lao động kỹ thuật nhưng giảm lao động phổ thông.
5. Maritime Logistics System
Biển phải là trung tâm của hệ thống kinh tế.
Hệ thống hàng hải không được hoạt động như cơ chế dịch chuyển hàng hóa tức thời.
Mỗi con tàu phải có:

* Cargo capacity.
* Movement speed.
* Loading speed.
* Unloading speed.
* Operating cost.
* Maintenance cost.
* Fuel consumption, nếu phù hợp với loại tàu.
* Assigned trade route.
* Current position.
* Cargo inventory.
* Operational status.

5.1 Trade Route Management
Người chơi có thể tạo các tuyến vận tải tự động với nhiều điểm dừng.
Mỗi tuyến đường hỗ trợ:

* Loading specific goods.
* Unloading specific goods.
* Minimum stock restrictions.
* Maximum delivery quantities.
* Cargo allocation.
* Route priorities.
* Multiple ships per route.
* Multi-stop transportation.
* Import and export operations.

Hỗ trợ các mô hình logistics:

* Point-to-Point.
* Hub-and-Spoke.
* Milk Run.
* Regional Distribution Networks.

Năng lực vận tải phải phụ thuộc vào sức chứa tàu và thời gian hoàn thành một chu kỳ vận chuyển.
Một nền kinh tế có sản lượng cao vẫn có thể thiếu hàng hóa nếu năng lực logistics không đủ.
5.2 Port and Harbor System
Mỗi cảng có các giới hạn:

* Number of docking slots.
* Loading and unloading throughput.
* Warehouse capacity.
* Ship traffic capacity.
* Queue management.
* Operating costs.

Tắc nghẽn cảng phải có khả năng xảy ra thực sự.
Người chơi có thể đầu tư vào:

* Additional piers.
* Warehouses.
* Cargo handling equipment.
* Port expansions.
* Shipyards.
* Repair facilities.

Việc mở rộng đội tàu mà không nâng cấp cảng có thể làm giảm hiệu quả logistics của toàn hệ thống.
5.3 Inventory Management
Mỗi hòn đảo phải có hệ thống tồn kho riêng biệt.
Hỗ trợ:

* Safety Stock.
* Minimum Stock.
* Maximum Storage.
* Inventory Reservation.
* Stockout Detection.
* Inventory Turnover.
* Supply Forecasting.

Hàng hóa chỉ được sử dụng tại một đảo khi thực sự tồn tại trong kho của đảo đó hoặc được giao đến từ một tuyến vận tải.
6. Market and Trading System
Khác với những game sử dụng giá hàng hóa cố định, tôi muốn xây dựng một thị trường có khả năng phản ứng với trạng thái nền kinh tế.
Giá hàng hóa có thể thay đổi dựa trên:

* Tổng cung.
* Tổng cầu.
* Mức độ khan hiếm.
* Chi phí vận chuyển.
* Chi phí sản xuất.
* Năng lực nhập khẩu.
* Hoạt động của các đối thủ AI.
* Các sự kiện kinh tế.

Hệ thống thương mại hỗ trợ:

* Import and Export.
* Trade Agreements.
* Automated Buy/Sell Orders.
* Long-term Supply Contracts.
* Barter Contracts.
* Regional Markets.
* Trade Tariffs.

Người chơi có thể phát triển một nền kinh tế định hướng xuất khẩu, tập trung sản xuất những mặt hàng có lợi thế và nhập khẩu những mặt hàng kém hiệu quả.
Cơ chế giá cần có giới hạn biến động và phương pháp làm mượt để tránh các vòng phản hồi khiến thị trường mất ổn định ngoài chủ đích thiết kế.
7. Financial System
Hệ thống tài chính phải bao gồm:
Revenue:

* Population taxes.
* Consumer goods revenue, nếu sử dụng mô hình thu nhập từ tiêu dùng.
* Export revenue.
* Commercial revenue.
* Port service fees.
* Tourism revenue.
* Investment income.

Expenses:

* Building maintenance.
* Transportation costs.
* Workforce expenses.
* Infrastructure maintenance.
* Import costs.
* Construction costs.
* Energy costs.
* Debt interest.

Các nguồn thu phải được định nghĩa rõ để tránh ghi nhận trùng doanh thu và thuế.
Hệ thống cần theo dõi:

* Cash Flow.
* Operating Profit.
* Capital Expenditure.
* Operating Expenditure.
* Assets.
* Liabilities.
* Debt.
* Return on Investment.
* Economic Growth.

Người chơi có thể sở hữu nhiều tài nguyên nhưng vẫn phá sản nếu quản trị dòng tiền không hiệu quả.
8. Infrastructure and Technology
Cơ sở hạ tầng tác động trực tiếp đến hiệu suất nền kinh tế.
Bao gồm:

* Roads.
* Railways.
* Electricity Networks.
* Warehouses.
* Ports.
* Public Services.
* Educational Facilities.
* Industrial Infrastructure.

Technology Tree không chỉ dùng để mở khóa công trình mà còn cho phép:

* Tăng năng suất lao động.
* Giảm chi phí sản xuất.
* Tăng hiệu suất vận tải.
* Giảm tiêu hao nguyên liệu.
* Tăng năng lực cảng.
* Tự động hóa sản xuất.
* Phát triển các ngành công nghiệp mới.

9. AI Competitors
Các đối thủ AI phải hoạt động trong cùng một hệ thống kinh tế với người chơi.
AI có thể:

* Khai thác tài nguyên.
* Xây dựng thành phố.
* Phát triển công nghiệp.
* Thiết lập tuyến thương mại.
* Mua bán hàng hóa.
* Chuyên môn hóa nền kinh tế.
* Cạnh tranh tài nguyên.
* Đầu tư cơ sở hạ tầng.
* Phản ứng trước biến động thị trường.

Ưu tiên sử dụng Utility AI hoặc Rule-based Decision Making trong giai đoạn đầu.
Không sử dụng cơ chế tự sinh tài nguyên và tiền cho AI một cách tùy tiện. Nếu cần hỗ trợ độ khó, các lợi thế này phải được định nghĩa rõ ràng.
10. Economic Events and Systemic Risks
Nền kinh tế phải có khả năng gặp các biến cố:

* Supply Chain Disruption.
* Resource Depletion.
* Port Congestion.
* Labor Shortage.
* Energy Shortage.
* Economic Recession.
* Inflation.
* Market Oversupply.
* Natural Disasters.
* Trade Embargoes.

Các biến cố phải tạo ra tác động dây chuyền.
Ví dụ:
Thiếu than → giảm sản lượng thép → thiếu máy móc → giảm năng lực sản xuất → giảm nguồn cung hàng tiêu dùng → giảm thu nhập → suy thoái kinh tế.
Những cuộc khủng hoảng có thể phát sinh tự nhiên từ trạng thái hệ thống thay vì chỉ được kích hoạt bởi random events.
11. Economic Analytics Interface
Người chơi cần có một hệ thống thống kê đủ chi tiết để phân tích nền kinh tế.
Dashboard bao gồm:

* Production vs. Consumption.
* Supply vs. Demand.
* Inventory Trends.
* Resource Shortages.
* Financial Statements.
* Trade Route Efficiency.
* Ship Utilization.
* Port Utilization.
* Population Needs.
* Workforce Distribution.
* Market Price History.
* Production Chain Visualization.
* Supply Chain Bottleneck Detection.

Hệ thống cần cho phép người chơi xác định nguyên nhân của một vấn đề kinh tế thay vì chỉ hiển thị thông báo thiếu tài nguyên.
Ví dụ:
Coffee Shortage
Root Cause:

* Demand: 12 units/minute.
* Production: 15 units/minute.
* Transportation throughput: 8 units/minute.
* Bottleneck: Maritime transportation.

12. Technical Architecture
Thiết kế hệ thống theo hướng data-driven và simulation-driven.
Tách riêng simulation logic khỏi rendering, UI và input handling.
Các module chính:

* World System.
* Resource System.
* Inventory System.
* Production System.
* Population System.
* Workforce System.
* Logistics System.
* Trade System.
* Market System.
* Financial System.
* Infrastructure System.
* Technology System.
* AI Decision System.
* Event System.
* Analytics System.
* Save/Load System.

Sử dụng fixed-timestep simulation hoặc discrete-event simulation, hoặc kết hợp cả hai nếu có lợi về hiệu năng.
Các yêu cầu kỹ thuật:

* Deterministic simulation với cùng seed và cùng chuỗi input.
* Configurable simulation speed.
* Headless simulation support.
* Data-driven resource and building definitions.
* Reproducible economic scenarios.
* Modular architecture.
* Efficient memory management.
* Extensible save-file format.
* Automated simulation testing.
* Profiling and performance monitoring.

Không được để economic simulation phụ thuộc trực tiếp vào frame rate.
Ưu tiên khả năng chạy hàng nghìn công trình, nhiều đảo và nhiều tàu vận tải mà không gây suy giảm hiệu năng nghiêm trọng.
13. Mathematical Modeling
Biểu diễn nền kinh tế dưới dạng directed weighted multigraph.

* Nodes: Islands, production facilities, ports, warehouses and markets.
* Edges: Transportation routes and resource flows.
* Capacity: Production and transportation limits.
* Cost: Production, storage and transportation costs.
* Supply: Available resources.
* Demand: Resource requirements.

Nghiên cứu khả năng ứng dụng:

* Graph Theory.
* Network Flow Optimization.
* Discrete Event Simulation.
* Queueing Theory.
* Agent-Based Modeling.
* Inventory Optimization.
* Multi-Commodity Flow.
* Resource Allocation.
* Economic Equilibrium Modeling.

Các phương pháp toán học phải phục vụ trực tiếp gameplay và simulation accuracy, không được đưa vào chỉ để tăng độ phức tạp kỹ thuật.
14. Simulation Validation
Xây dựng automated tests cho các tình huống:

* Sản xuất đủ nhưng vận tải không đủ.
* Vận tải đủ nhưng sản xuất không đủ.
* Thiếu nguyên liệu trong chuỗi sản xuất nhiều cấp.
* Tắc nghẽn cảng.
* Kho hàng đầy.
* Thiếu lực lượng lao động.
* Doanh thu thấp hơn chi phí vận hành.
* Biến động cung cầu.
* Khủng hoảng kinh tế dây chuyền.
* Phục hồi sau gián đoạn chuỗi cung ứng.
* Tính nhất quán của tài nguyên và tài chính.
* Save/Load không làm thay đổi trạng thái mô phỏng.
* Kết quả mô phỏng có thể tái lập.

Định nghĩa các invariants để phát hiện lỗi logic, chẳng hạn tồn kho âm, hàng hóa tự nhân bản hoặc doanh thu được ghi nhận nhiều lần.
15. Development Constraints
Đây là một dự án indie có nguồn lực phát triển hạn chế.
Không ưu tiên trong giai đoạn đầu:

* Đồ họa AAA.
* Multiplayer.
* Combat system.
* Photorealistic rendering.
* Complex character animations.

Ưu tiên xây dựng một simulation engine hoàn chỉnh, sau đó mới phát triển phần trình bày trực quan.
Phạm vi MVP có thể nhỏ về số lượng tài nguyên, công trình, tàu và hòn đảo, nhưng kiến trúc phải cho phép mở rộng toàn bộ game logic đã mô tả.
16. Your Assignment
Act as a Senior Game Systems Designer, Economic Simulation Engineer and Software Architect.
Trước khi viết code, hãy:

1. Phân tích tính khả thi của dự án.
2. Xác định các dependency giữa từng game system.
3. Đề xuất game engine, programming language và technology stack phù hợp với một indie developer.
4. So sánh các phương pháp triển khai simulation engine.
5. Thiết kế kiến trúc tổng thể.
6. Xây dựng mathematical models cho từng hệ thống kinh tế.
7. Thiết kế data model và resource definitions.
8. Xác định simulation update order.
9. Đề xuất project directory structure.
10. Xác định MVP và các giai đoạn mở rộng.
11. Xây dựng testing strategy và performance benchmarks.
12. Phân tích technical risks, economic exploits và edge cases.

Các tài liệu đầu ra mong muốn:

* GAME_DESIGN_DOCUMENT.md
* ECONOMIC_MODEL.md
* SYSTEM_ARCHITECTURE.md
* DATA_SCHEMA.md
* SIMULATION_SPECIFICATION.md
* DEVELOPMENT_ROADMAP.md
* TESTING_STRATEGY.md
* TECHNICAL_RISKS.md

Không triển khai toàn bộ game ngay lập tức.
Không thay thế những cơ chế kinh tế cốt lõi bằng các giá trị giả lập thiếu cơ sở.
Không tự ý loại bỏ game logic quan trọng chỉ để đơn giản hóa việc lập trình.
Nếu một hệ thống chưa khả thi trong MVP, hãy phân loại nó vào giai đoạn phát triển tiếp theo và đảm bảo kiến trúc hiện tại có thể hỗ trợ việc bổ sung hệ thống đó.
The primary objective is to build a coherent, interconnected, extensible economic simulation rather than a collection of isolated city-building mechanics.
