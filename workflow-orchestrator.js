class WorkflowOrchestrator {
    constructor() {
        this.canvas = document.getElementById('workflow-canvas');
        this.connectionsSvg = document.getElementById('connections-svg');
        this.nodes = new Map();
        this.connections = [];
        this.selectedNode = null;
        this.isDragging = false;
        this.isConnecting = false;
        this.connectionStart = null;
        this.dragOffset = { x: 0, y: 0 };
        this.nodeCounter = 0;
        
        this.initializeEventListeners();
        this.initializeExistingNodes();
        this.setupSVGArrowMarker();
        this.drawConnections();
        this.initializeAgentOverlay();
    }

    initializeEventListeners() {
        // Canvas events
        this.canvas.addEventListener('click', this.handleCanvasClick.bind(this));
        this.canvas.addEventListener('dragover', this.handleDragOver.bind(this));
        this.canvas.addEventListener('drop', this.handleDrop.bind(this));

        // Library item drag events
        document.querySelectorAll('.action-item, .playbook-item, .script-item').forEach(item => {
            item.addEventListener('dragstart', this.handleDragStart.bind(this));
        });

        // Modal events
        document.getElementById('save-config').addEventListener('click', this.saveNodeConfig.bind(this));
        document.getElementById('cancel-config').addEventListener('click', this.closeModal.bind(this));
        document.querySelector('.modal-close').addEventListener('click', this.closeModal.bind(this));

        // Toolbar events
        document.querySelector('[title="Clear Canvas"]').addEventListener('click', this.clearCanvas.bind(this));
        document.querySelector('[title="Zoom In"]').addEventListener('click', () => this.zoom(1.2));
        document.querySelector('[title="Zoom Out"]').addEventListener('click', () => this.zoom(0.8));
        document.querySelector('[title="Fit to Screen"]').addEventListener('click', this.fitToScreen.bind(this));

        // Workflow action buttons
        document.querySelector('.btn-primary').addEventListener('click', this.runWorkflow.bind(this));
        document.querySelector('.btn-secondary').addEventListener('click', this.saveWorkflow.bind(this));

        // Keyboard events
        document.addEventListener('keydown', this.handleKeydown.bind(this));
    }

    initializeExistingNodes() {
        // Register existing nodes in the canvas
        const existingNodes = this.canvas.querySelectorAll('.workflow-node');
        existingNodes.forEach(nodeElement => {
            this.registerNode(nodeElement);
        });
    }

    registerNode(nodeElement) {
        const nodeId = nodeElement.dataset.nodeId;
        this.nodes.set(nodeId, {
            element: nodeElement,
            type: this.getNodeType(nodeElement),
            config: this.getNodeConfig(nodeElement)
        });

        // Add event listeners
        nodeElement.addEventListener('mousedown', this.handleNodeMouseDown.bind(this));
        nodeElement.addEventListener('click', this.handleNodeClick.bind(this));
        nodeElement.addEventListener('dblclick', this.handleNodeDoubleClick.bind(this));

        // Add connection point events
        const outputs = nodeElement.querySelectorAll('.node-output');
        const inputs = nodeElement.querySelectorAll('.node-input');

        outputs.forEach(output => {
            output.addEventListener('mousedown', this.startConnection.bind(this));
        });

        inputs.forEach(input => {
            input.addEventListener('mouseup', this.endConnection.bind(this));
        });
    }

    getNodeType(nodeElement) {
        if (nodeElement.classList.contains('start-node')) return 'start';
        if (nodeElement.classList.contains('end-node')) return 'end';
        if (nodeElement.classList.contains('check-node')) return 'check';
        if (nodeElement.classList.contains('condition-node')) return 'condition';
        if (nodeElement.classList.contains('action-node')) return 'action';
        return 'unknown';
    }

    getNodeConfig(nodeElement) {
        return {
            name: nodeElement.querySelector('.node-label')?.textContent || 'Unnamed Node',
            position: {
                x: parseInt(nodeElement.style.left),
                y: parseInt(nodeElement.style.top)
            }
        };
    }

    handleDragStart(e) {
        const actionType = e.target.closest('[data-action], [data-playbook], [data-script]');
        if (actionType) {
            e.dataTransfer.setData('text/plain', JSON.stringify({
                type: actionType.dataset.action || actionType.dataset.playbook || actionType.dataset.script,
                category: actionType.classList.contains('action-item') ? 'action' : 
                         actionType.classList.contains('playbook-item') ? 'playbook' : 'script',
                label: actionType.textContent.trim()
            }));
        }
    }

    handleDragOver(e) {
        e.preventDefault();
        this.canvas.classList.add('drag-over');
    }

    handleDrop(e) {
        e.preventDefault();
        this.canvas.classList.remove('drag-over');

        try {
            const data = JSON.parse(e.dataTransfer.getData('text/plain'));
            const rect = this.canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            this.createNode(data, x, y);
        } catch (error) {
            console.error('Error parsing drop data:', error);
        }
    }

    createNode(data, x, y) {
        this.nodeCounter++;
        const nodeId = `node-${this.nodeCounter}`;
        
        const nodeElement = document.createElement('div');
        nodeElement.className = `workflow-node ${data.category}-node`;
        nodeElement.dataset.nodeId = nodeId;
        nodeElement.style.left = `${x}px`;
        nodeElement.style.top = `${y}px`;

        nodeElement.innerHTML = `
            <div class="node-input" data-input="main"></div>
            <div class="node-content">
                <div class="node-label">${data.label}</div>
            </div>
            <div class="node-output" data-output="main"></div>
        `;

        this.canvas.appendChild(nodeElement);
        this.registerNode(nodeElement);

        // Auto-open configuration modal for new nodes
        setTimeout(() => {
            this.openNodeConfig(nodeElement);
        }, 100);
    }

    handleNodeMouseDown(e) {
        if (e.target.classList.contains('node-output') || e.target.classList.contains('node-input')) {
            return; // Let connection handling take over
        }

        this.isDragging = true;
        this.selectedNode = e.currentTarget;
        
        const rect = this.selectedNode.getBoundingClientRect();
        const canvasRect = this.canvas.getBoundingClientRect();
        
        this.dragOffset = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };

        this.selectedNode.classList.add('selected');
        
        document.addEventListener('mousemove', this.handleNodeDrag.bind(this));
        document.addEventListener('mouseup', this.handleNodeDragEnd.bind(this));
        
        e.preventDefault();
    }

    handleNodeDrag(e) {
        if (!this.isDragging || !this.selectedNode) return;

        const canvasRect = this.canvas.getBoundingClientRect();
        const x = e.clientX - canvasRect.left - this.dragOffset.x;
        const y = e.clientY - canvasRect.top - this.dragOffset.y;

        this.selectedNode.style.left = `${Math.max(0, x)}px`;
        this.selectedNode.style.top = `${Math.max(0, y)}px`;

        this.drawConnections();
    }

    handleNodeDragEnd(e) {
        if (this.isDragging && this.selectedNode) {
            this.selectedNode.classList.remove('selected');
            this.isDragging = false;
            this.selectedNode = null;
        }

        document.removeEventListener('mousemove', this.handleNodeDrag.bind(this));
        document.removeEventListener('mouseup', this.handleNodeDragEnd.bind(this));
    }

    handleNodeClick(e) {
        e.stopPropagation();
        
        // Clear previous selections
        document.querySelectorAll('.workflow-node.selected').forEach(node => {
            node.classList.remove('selected');
        });
        
        e.currentTarget.classList.add('selected');
        this.selectedNode = e.currentTarget;
    }

    handleNodeDoubleClick(e) {
        e.stopPropagation();
        this.openNodeConfig(e.currentTarget);
    }

    handleCanvasClick(e) {
        if (e.target === this.canvas) {
            // Clear all selections
            document.querySelectorAll('.workflow-node.selected').forEach(node => {
                node.classList.remove('selected');
            });
            this.selectedNode = null;
        }
    }

    startConnection(e) {
        e.stopPropagation();
        this.isConnecting = true;
        this.connectionStart = {
            node: e.target.closest('.workflow-node'),
            output: e.target.dataset.output
        };
        
        document.addEventListener('mousemove', this.handleConnectionDrag.bind(this));
        document.addEventListener('mouseup', this.cancelConnection.bind(this));
    }

    handleConnectionDrag(e) {
        // Visual feedback for connection dragging could be added here
    }

    endConnection(e) {
        if (!this.isConnecting || !this.connectionStart) return;

        const targetNode = e.target.closest('.workflow-node');
        const targetInput = e.target.dataset.input;

        if (targetNode && targetInput && targetNode !== this.connectionStart.node) {
            this.createConnection(this.connectionStart, {
                node: targetNode,
                input: targetInput
            });
        }

        this.cancelConnection();
    }

    cancelConnection() {
        this.isConnecting = false;
        this.connectionStart = null;
        document.removeEventListener('mousemove', this.handleConnectionDrag.bind(this));
        document.removeEventListener('mouseup', this.cancelConnection.bind(this));
    }

    createConnection(start, end) {
        const connection = {
            id: `connection-${Date.now()}`,
            from: {
                nodeId: start.node.dataset.nodeId,
                output: start.output
            },
            to: {
                nodeId: end.node.dataset.nodeId,
                input: end.input
            }
        };

        this.connections.push(connection);
        this.drawConnections();
    }

    setupSVGArrowMarker() {
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
        
        marker.setAttribute('id', 'arrowhead');
        marker.setAttribute('markerWidth', '10');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('refX', '9');
        marker.setAttribute('refY', '3.5');
        marker.setAttribute('orient', 'auto');
        
        const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        polygon.setAttribute('points', '0 0, 10 3.5, 0 7');
        polygon.setAttribute('fill', '#6366f1');
        
        marker.appendChild(polygon);
        defs.appendChild(marker);
        this.connectionsSvg.appendChild(defs);
    }

    drawConnections() {
        // Clear existing connections
        const existingPaths = this.connectionsSvg.querySelectorAll('.connection-line');
        existingPaths.forEach(path => path.remove());

        this.connections.forEach(connection => {
            const fromNode = document.querySelector(`[data-node-id="${connection.from.nodeId}"]`);
            const toNode = document.querySelector(`[data-node-id="${connection.to.nodeId}"]`);

            if (fromNode && toNode) {
                const fromRect = fromNode.getBoundingClientRect();
                const toRect = toNode.getBoundingClientRect();
                const canvasRect = this.canvas.getBoundingClientRect();

                const fromX = fromRect.left - canvasRect.left + fromRect.width / 2;
                const fromY = fromRect.bottom - canvasRect.top;
                const toX = toRect.left - canvasRect.left + toRect.width / 2;
                const toY = toRect.top - canvasRect.top;

                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                const d = this.createCurvePath(fromX, fromY, toX, toY);
                
                path.setAttribute('d', d);
                path.setAttribute('class', 'connection-line');
                
                this.connectionsSvg.appendChild(path);
            }
        });
    }

    createCurvePath(x1, y1, x2, y2) {
        const midY = (y1 + y2) / 2;
        return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
    }

    openNodeConfig(nodeElement) {
        const modal = document.getElementById('node-config-modal');
        const nodeNameInput = document.getElementById('node-name');
        const nodeDescriptionInput = document.getElementById('node-description');
        
        const currentName = nodeElement.querySelector('.node-label').textContent;
        nodeNameInput.value = currentName;
        
        modal.classList.add('active');
        modal.dataset.configNodeId = nodeElement.dataset.nodeId;
    }

    saveNodeConfig() {
        const modal = document.getElementById('node-config-modal');
        const nodeId = modal.dataset.configNodeId;
        const nodeName = document.getElementById('node-name').value;
        
        const nodeElement = document.querySelector(`[data-node-id="${nodeId}"]`);
        if (nodeElement) {
            const labelElement = nodeElement.querySelector('.node-label');
            if (labelElement) {
                labelElement.textContent = nodeName;
            }
        }
        
        this.closeModal();
    }

    closeModal() {
        const modal = document.getElementById('node-config-modal');
        modal.classList.remove('active');
    }

    clearCanvas() {
        if (confirm('Are you sure you want to clear the entire workflow?')) {
            const userNodes = this.canvas.querySelectorAll('.workflow-node:not([data-node-id="start"]):not([data-node-id="end"])');
            userNodes.forEach(node => node.remove());
            
            this.connections = [];
            this.drawConnections();
            this.nodeCounter = 0;
        }
    }

    zoom(factor) {
        const canvas = this.canvas;
        const currentScale = canvas.style.transform.match(/scale\(([^)]+)\)/);
        const currentScaleValue = currentScale ? parseFloat(currentScale[1]) : 1;
        const newScale = Math.max(0.5, Math.min(2, currentScaleValue * factor));
        
        canvas.style.transform = `scale(${newScale})`;
        canvas.style.transformOrigin = 'top left';
    }

    fitToScreen() {
        this.canvas.style.transform = 'scale(1)';
        this.canvas.scrollTop = 0;
        this.canvas.scrollLeft = 0;
    }

    async runWorkflow() {
        const startNode = document.querySelector('[data-node-id="start"]');
        if (!startNode) {
            alert('No start node found!');
            return;
        }

        // Simulate workflow execution
        await this.executeNode(startNode);
    }

    async executeNode(nodeElement) {
        nodeElement.classList.add('node-executing');
        
        // Simulate execution time
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        nodeElement.classList.remove('node-executing');
        
        // Find next nodes and execute them
        const nodeId = nodeElement.dataset.nodeId;
        const nextConnections = this.connections.filter(conn => conn.from.nodeId === nodeId);
        
        for (const connection of nextConnections) {
            const nextNode = document.querySelector(`[data-node-id="${connection.to.nodeId}"]`);
            if (nextNode && !nextNode.classList.contains('end-node')) {
                await this.executeNode(nextNode);
            }
        }
    }

    saveWorkflow() {
        const workflowData = {
            nodes: Array.from(this.nodes.entries()).map(([id, node]) => ({
                id,
                type: node.type,
                config: node.config,
                position: {
                    x: parseInt(node.element.style.left),
                    y: parseInt(node.element.style.top)
                }
            })),
            connections: this.connections
        };

        // For demo purposes, save to localStorage
        localStorage.setItem('falcon-workflow', JSON.stringify(workflowData));
        
        // Show success message
        this.showNotification('Workflow saved successfully!', 'success');
    }

    loadWorkflow() {
        const saved = localStorage.getItem('falcon-workflow');
        if (saved) {
            const workflowData = JSON.parse(saved);
            
            // Clear current workflow
            this.clearCanvas();
            
            // Recreate nodes
            workflowData.nodes.forEach(nodeData => {
                if (nodeData.id !== 'start' && nodeData.id !== 'end') {
                    this.createNodeFromData(nodeData);
                }
            });
            
            // Recreate connections
            this.connections = workflowData.connections;
            this.drawConnections();
        }
    }

    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 24px;
            background: ${type === 'success' ? '#10b981' : '#6366f1'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            z-index: 10000;
            animation: slideIn 0.3s ease;
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    handleKeydown(e) {
        if (e.key === 'Delete' && this.selectedNode) {
            if (this.selectedNode.dataset.nodeId !== 'start' && this.selectedNode.dataset.nodeId !== 'end') {
                const nodeId = this.selectedNode.dataset.nodeId;
                
                // Remove connections
                this.connections = this.connections.filter(conn => 
                    conn.from.nodeId !== nodeId && conn.to.nodeId !== nodeId
                );
                
                // Remove node
                this.selectedNode.remove();
                this.nodes.delete(nodeId);
                this.selectedNode = null;
                
                this.drawConnections();
            }
        }
    }

    // Agent Overlay Methods
    initializeAgentOverlay() {
        this.agentOverlay = document.getElementById('agentOverlay');
        this.selectedActions = new Set();
        
        // Event listeners for agent overlay
        document.getElementById('openAgentOverlay').addEventListener('click', this.openAgentOverlay.bind(this));
        document.getElementById('closeAgentOverlay').addEventListener('click', this.closeAgentOverlay.bind(this));
        
        // Mode switching
        document.querySelectorAll('.mode-tab').forEach(tab => {
            tab.addEventListener('click', this.switchMode.bind(this));
        });
        
        // Action chips
        document.querySelectorAll('.action-chip').forEach(chip => {
            chip.addEventListener('click', this.toggleActionChip.bind(this));
        });
        
        // Form actions
        document.getElementById('generateWorkflow').addEventListener('click', this.generateWorkflow.bind(this));
        document.getElementById('uploadPlaybook').addEventListener('click', this.uploadPlaybook.bind(this));
        document.getElementById('startManual').addEventListener('click', this.startManualMode.bind(this));
        
        // Quick start options
        document.querySelectorAll('.quick-option').forEach(option => {
            option.addEventListener('click', this.selectTemplate.bind(this));
        });
        
        // Close overlay when clicking outside
        this.agentOverlay.addEventListener('click', (e) => {
            if (e.target === this.agentOverlay) {
                this.closeAgentOverlay();
            }
        });
    }

    openAgentOverlay() {
        this.agentOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    closeAgentOverlay() {
        this.agentOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    switchMode(e) {
        const mode = e.target.dataset.mode;
        
        // Update tabs
        document.querySelectorAll('.mode-tab').forEach(tab => {
            tab.classList.remove('active');
        });
        e.target.classList.add('active');
        
        // Update content
        document.querySelectorAll('.mode-content').forEach(content => {
            content.classList.remove('active');
        });
        
        if (mode === 'agent') {
            document.getElementById('agentMode').classList.add('active');
        } else {
            document.getElementById('selfServeMode').classList.add('active');
        }
    }

    toggleActionChip(e) {
        const chip = e.target;
        const action = chip.dataset.action;
        
        if (chip.classList.contains('selected')) {
            chip.classList.remove('selected');
            this.selectedActions.delete(action);
        } else {
            chip.classList.add('selected');
            this.selectedActions.add(action);
            
            // Add to the appropriate textarea
            this.addActionToTextarea(action);
        }
    }

    addActionToTextarea(action) {
        const specificActionsTextarea = document.getElementById('specificActions');
        const currentValue = specificActionsTextarea.value;
        
        if (currentValue) {
            specificActionsTextarea.value = currentValue + ', ' + action;
        } else {
            specificActionsTextarea.value = action;
        }
    }

    async generateWorkflow() {
        const workflowIntent = document.getElementById('workflowIntent').value;
        const specificActions = document.getElementById('specificActions').value;
        const customRequirements = document.getElementById('customRequirements').value;
        
        if (!workflowIntent.trim()) {
            this.showNotification('Please describe your workflow intent', 'warning');
            return;
        }
        
        // Show loading state
        const generateBtn = document.getElementById('generateWorkflow');
        const originalText = generateBtn.innerHTML;
        generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
        generateBtn.disabled = true;
        
        try {
            // Simulate AI workflow generation
            await this.simulateWorkflowGeneration(workflowIntent, specificActions, customRequirements);
            
            this.showNotification('Workflow generated successfully!', 'success');
            this.closeAgentOverlay();
        } catch (error) {
            this.showNotification('Failed to generate workflow. Please try again.', 'error');
        } finally {
            generateBtn.innerHTML = originalText;
            generateBtn.disabled = false;
        }
    }

    async simulateWorkflowGeneration(intent, actions, requirements) {
        // Simulate processing time
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Clear existing workflow
        this.clearCanvas();
        
        // Generate nodes based on input
        const nodes = this.parseAndCreateNodes(intent, actions, requirements);
        
        // Position and create nodes
        let yPosition = 100;
        const xCenter = this.canvas.clientWidth / 2 - 80;
        
        for (let i = 0; i < nodes.length; i++) {
            const nodeData = nodes[i];
            const position = { x: xCenter, y: yPosition };
            
            this.createNodeFromData(nodeData, position);
            yPosition += 120;
        }
        
        // Auto-connect nodes
        this.autoConnectGeneratedNodes();
    }

    parseAndCreateNodes(intent, actions, requirements) {
        const nodes = [];
        
        // Always start with a Start node
        nodes.push({ type: 'start', label: 'Start', icon: '▶' });
        
        // Parse actions and create appropriate nodes
        if (actions.toLowerCase().includes('oob')) {
            nodes.push({ type: 'check', label: 'Run OOB test', icon: '🔧' });
        }
        
        if (actions.toLowerCase().includes('lenel')) {
            nodes.push({ type: 'check', label: 'Lenel Test', icon: '🔐' });
        }
        
        if (actions.toLowerCase().includes('snmp')) {
            nodes.push({ type: 'check', label: 'SNMP Availability', icon: '📊' });
        }
        
        // Add condition node if there are multiple checks
        if (nodes.length > 2) {
            nodes.push({ type: 'condition', label: 'If Condition', icon: '❓' });
        }
        
        // Add actions based on requirements
        if (requirements.toLowerCase().includes('email')) {
            nodes.push({ type: 'action', label: 'Send email', icon: '📧' });
        }
        
        if (requirements.toLowerCase().includes('ticket')) {
            nodes.push({ type: 'action', label: 'Get status like creating ticket or extract data from device', icon: '🎫' });
        }
        
        // Always end with an End node
        nodes.push({ type: 'end', label: 'End', icon: '⏹' });
        
        return nodes;
    }

    createNodeFromData(nodeData, position) {
        const nodeId = `node-${this.nodeCounter++}`;
        const nodeElement = this.createNodeElement(nodeData.type, nodeData.label, nodeData.icon);
        
        nodeElement.style.left = position.x + 'px';
        nodeElement.style.top = position.y + 'px';
        nodeElement.id = nodeId;
        
        this.canvas.appendChild(nodeElement);
        this.nodes.set(nodeId, {
            element: nodeElement,
            type: nodeData.type,
            data: { label: nodeData.label }
        });
        
        this.attachNodeEvents(nodeElement);
        
        return nodeElement;
    }

    createNodeElement(type, label, icon) {
        const node = document.createElement('div');
        node.className = `workflow-node ${type}-node`;
        
        node.innerHTML = `
            <div class="node-input"></div>
            <div class="node-content">
                <div class="node-icon">${icon}</div>
                <div class="node-label">${label}</div>
            </div>
            <div class="node-output"></div>
        `;
        
        return node;
    }

    autoConnectGeneratedNodes() {
        const nodeElements = Array.from(this.canvas.querySelectorAll('.workflow-node'));
        
        for (let i = 0; i < nodeElements.length - 1; i++) {
            const fromNode = nodeElements[i];
            const toNode = nodeElements[i + 1];
            
            this.createConnection(fromNode.id, toNode.id);
        }
        
        this.drawConnections();
    }

    uploadPlaybook() {
        // Create file input
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json,.yaml,.yml';
        
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.processUploadedPlaybook(file);
            }
        });
        
        fileInput.click();
    }

    async processUploadedPlaybook(file) {
        try {
            const content = await file.text();
            let playbookData;
            
            if (file.name.endsWith('.json')) {
                playbookData = JSON.parse(content);
            } else {
                // Basic YAML parsing (you might want to use a proper YAML parser)
                this.showNotification('YAML playbooks will be supported in a future update', 'info');
                return;
            }
            
            this.loadPlaybookToWorkflow(playbookData);
            this.showNotification('Playbook uploaded successfully!', 'success');
            this.closeAgentOverlay();
        } catch (error) {
            this.showNotification('Failed to process playbook file', 'error');
        }
    }

    loadPlaybookToWorkflow(playbookData) {
        // Implementation for loading playbook data into workflow
        // This would parse the playbook structure and create appropriate nodes
        console.log('Loading playbook:', playbookData);
    }

    startManualMode() {
        this.closeAgentOverlay();
        this.showNotification('Manual mode activated. Drag components from the library to build your workflow.', 'info');
    }

    selectTemplate(e) {
        const template = e.currentTarget.dataset.template;
        
        // Remove selection from other templates
        document.querySelectorAll('.quick-option').forEach(option => {
            option.classList.remove('selected');
        });
        e.currentTarget.classList.add('selected');
        
        // Load template workflow
        this.loadTemplate(template);
    }

    loadTemplate(template) {
        this.clearCanvas();
        
        const templates = {
            monitoring: [
                { type: 'start', label: 'Start', icon: '▶' },
                { type: 'check', label: 'Check Device Uptime', icon: '📊' },
                { type: 'condition', label: 'If Condition', icon: '❓' },
                { type: 'action', label: 'Send email', icon: '📧' },
                { type: 'end', label: 'End', icon: '⏹' }
            ],
            incident: [
                { type: 'start', label: 'Start', icon: '▶' },
                { type: 'check', label: 'Preliminary Check 1', icon: '🔍' },
                { type: 'check', label: 'Preliminary Check 2', icon: '🔍' },
                { type: 'condition', label: 'If Condition', icon: '❓' },
                { type: 'action', label: 'Get status like creating ticket or extract data from device', icon: '🎫' },
                { type: 'end', label: 'End', icon: '⏹' }
            ],
            maintenance: [
                { type: 'start', label: 'Start', icon: '▶' },
                { type: 'action', label: 'Run an action or script/ playbook', icon: '🔧' },
                { type: 'action', label: 'Get status like creating ticket or extract data from device', icon: '📋' },
                { type: 'end', label: 'End', icon: '⏹' }
            ],
            blank: []
        };
        
        const templateNodes = templates[template] || [];
        
        let yPosition = 100;
        const xCenter = this.canvas.clientWidth / 2 - 80;
        
        templateNodes.forEach((nodeData, index) => {
            const position = { x: xCenter, y: yPosition };
            this.createNodeFromData(nodeData, position);
            yPosition += 120;
        });
        
        if (templateNodes.length > 1) {
            this.autoConnectGeneratedNodes();
        }
        
        this.closeAgentOverlay();
        this.showNotification(`${template.charAt(0).toUpperCase() + template.slice(1)} template loaded!`, 'success');
    }

    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : type === 'warning' ? 'exclamation-triangle' : 'info-circle'}"></i>
            <span>${message}</span>
        `;
        
        // Add to page
        document.body.appendChild(notification);
        
        // Show notification
        setTimeout(() => notification.classList.add('show'), 100);
        
        // Remove notification
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// CSS Animations
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); }
        to { transform: translateX(0); }
    }
    
    @keyframes slideOut {
        from { transform: translateX(0); }
        to { transform: translateX(100%); }
    }
`;
document.head.appendChild(style);

// Initialize the workflow orchestrator when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.workflowOrchestrator = new WorkflowOrchestrator();
});
